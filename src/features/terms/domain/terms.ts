/**
 * The terms of use the app ships (terms-acceptance): the date the text was settled. The backend
 * holds the version in force; both are ISO dates, so they compare as strings.
 */
export const TERMS_VERSION = '2026-12-17';

/**
 * `current`: the version in force, the oldest one that still lets a user in (the backend's);
 * `accepted`: the newest one the user accepted, on any device.
 */
export type TermsStatus = { current: string; accepted: string | null };

/**
 * - `pass`: this app's text, or a newer one, is accepted.
 * - `accept`: never accepted; `changed`: an earlier version was accepted.
 * - `update`: this app is older than the version in force and cannot accept it.
 */
export type TermsGate = 'pass' | 'accept' | 'changed' | 'update';

/** Each app asks for the text it carries, whatever other versions of the app show (2026-12-22). */
export function termsGate(bundled: string, { current, accepted }: TermsStatus): TermsGate {
  if (bundled < current) return 'update';
  if (accepted === null) return 'accept';
  return accepted >= bundled ? 'pass' : 'changed';
}

/**
 * The gate without the server: an earlier acceptance that is still in force lets the user in, and
 * this app's text is asked for once online. An app updated overnight must open without a signal.
 */
export function termsGateOffline(bundled: string, status: TermsStatus): TermsGate {
  const gate = termsGate(bundled, status);
  return gate === 'changed' && status.accepted! >= status.current ? 'pass' : gate;
}
