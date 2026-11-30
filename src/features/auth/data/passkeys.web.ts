import { isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js';

import { createLogger } from '@/core/logging/logger';
import { supabase } from '@/core/supabase';

const log = createLogger('Passkeys');

/** The relying party, the app's (`passkeys.ts`): passkeys stay bound to it for good. */
export const RP_ID = 'tourenbuddy.ch';

type JsonCredential = PublicKeyCredential & { toJSON(): object };
type WebAuthnStatics = {
  parseCreationOptionsFromJSON?: (o: object) => PublicKeyCredentialCreationOptions;
  parseRequestOptionsFromJSON?: (o: object) => PublicKeyCredentialRequestOptions;
  signalUnknownCredential?: (o: { rpId: string; credentialId: string }) => Promise<void>;
};
const webAuthn = (): WebAuthnStatics | undefined =>
  typeof PublicKeyCredential === 'undefined'
    ? undefined
    : (PublicKeyCredential as unknown as WebAuthnStatics);

/** The page is served from the relying party or one of its subdomains (polish-web D6b). */
export function onRelyingParty(hostname: string): boolean {
  return hostname === RP_ID || hostname.endsWith(`.${RP_ID}`);
}

/**
 * Passkeys on the web (owner, 2026-11-29): on tourenbuddy.ch in a browser that reads WebAuthn's
 * JSON options itself (Safari 18, Chrome 129, Firefox 119), so no base64url code here. Elsewhere,
 * localhost and previews included, nothing about passkeys shows.
 */
export const passkeysSupported =
  typeof window !== 'undefined' &&
  typeof webAuthn()?.parseRequestOptionsFromJSON === 'function' &&
  onRelyingParty(window.location.hostname);

export type PasskeyFailure =
  'cancelled' | 'noCredentials' | 'unknownCredential' | 'exists' | 'tooMany' | 'offline' | 'failed';

/** Why a passkey action failed, for the screens to put into words (`cancelled`: say nothing). */
export class PasskeyError extends Error {
  constructor(
    readonly reason: PasskeyFailure,
    cause?: unknown,
  ) {
    super(reason, { cause });
    this.name = 'PasskeyError';
  }
}

export type PasskeyItem = { id: string; name?: string; createdAt: string };

type Credential = Parameters<typeof supabase.auth.passkey.verifyAuthentication>[0]['credential'];

/**
 * The browser's answer. It says `NotAllowedError` alike for a closed prompt, a timeout and no
 * passkey on this device, so all read as cancelled: the prompt itself told the user.
 */
export function fromBrowser(error: unknown): PasskeyError {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'AbortError')
    return new PasskeyError('cancelled', error);
  if (name === 'InvalidStateError') return new PasskeyError('exists', error);
  log.warn('The browser refused the passkey', error);
  return new PasskeyError('failed', error);
}

function fromServer(error: unknown): PasskeyError {
  if (isAuthRetryableFetchError(error) && error.status === 0) {
    return new PasskeyError('offline', error);
  }
  switch (isAuthApiError(error) ? error.code : undefined) {
    case 'webauthn_credential_not_found':
      return new PasskeyError('unknownCredential', error);
    case 'webauthn_credential_exists':
      return new PasskeyError('exists', error);
    case 'too_many_passkeys':
      return new PasskeyError('tooMany', error);
    default:
      log.warn('The auth server refused the passkey', error);
      return new PasskeyError('failed', error);
  }
}

async function browserCredential(get: () => Promise<Credential | null>): Promise<JsonCredential> {
  try {
    const credential = (await get()) as JsonCredential | null;
    if (!credential) throw new PasskeyError('cancelled');
    return credential;
  } catch (err) {
    throw err instanceof PasskeyError ? err : fromBrowser(err);
  }
}

/** Signs in with a passkey the user picks in the browser's prompt; the passkey names the account. */
export async function signInWithPasskey(): Promise<void> {
  const { data: start, error } = await supabase.auth.passkey.startAuthentication();
  if (error) throw fromServer(error);
  const rpId = start.options.rpId ?? RP_ID;
  const publicKey = webAuthn()!.parseRequestOptionsFromJSON!({ ...start.options, rpId });
  const credential = await browserCredential(
    () => navigator.credentials.get({ publicKey }) as Promise<Credential | null>,
  );

  const { error: verifyError } = await supabase.auth.passkey.verifyAuthentication({
    challengeId: start.challenge_id,
    credential: credential.toJSON() as Credential,
  });
  if (!verifyError) return;
  const failure = fromServer(verifyError);
  if (failure.reason === 'unknownCredential') {
    // The browser's own passkey list drops it where it can (Chrome 132+); best effort.
    webAuthn()
      ?.signalUnknownCredential?.({ rpId, credentialId: credential.id })
      ?.catch((err: unknown) => log.warn('Could not report the unknown passkey', err));
  }
  throw failure;
}

/** Registers a new passkey for the signed-in user (the browser's prompt). */
export async function addPasskey(): Promise<void> {
  const { data: start, error } = await supabase.auth.passkey.startRegistration();
  if (error) throw fromServer(error);
  const publicKey = webAuthn()!.parseCreationOptionsFromJSON!({
    ...start.options,
    rp: { ...start.options.rp, id: start.options.rp.id ?? RP_ID },
  });
  const credential = await browserCredential(
    () => navigator.credentials.create({ publicKey }) as Promise<Credential | null>,
  );

  const { error: verifyError } = await supabase.auth.passkey.verifyRegistration({
    challengeId: start.challenge_id,
    credential: credential.toJSON() as Credential,
  });
  if (verifyError) throw fromServer(verifyError);
}

export async function listPasskeys(): Promise<PasskeyItem[]> {
  const { data, error } = await supabase.auth.passkey.list();
  if (error) throw fromServer(error);
  return data.map((item) => ({
    id: item.id,
    name: item.friendly_name,
    createdAt: item.created_at,
  }));
}

export async function deletePasskey(id: string): Promise<void> {
  const { error } = await supabase.auth.passkey.delete({ passkeyId: id });
  if (error) throw fromServer(error);
}
