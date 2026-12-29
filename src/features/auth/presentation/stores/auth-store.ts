import { isAuthRetryableFetchError, type User } from '@supabase/supabase-js';
import { create } from 'zustand';

import { bounded } from '@/core/async';
import { authStorage, storageReady } from '@/core/auth/auth-storage';
import { sessionTrust } from '@/core/auth/session-trust';
import { sessionUser } from '@/core/auth/session-user';
import i18n from '@/core/i18n';
import { createLogger } from '@/core/logging/logger';
import { forgetAccounts } from '@/core/offline/session';
import { sessionKey, supabase } from '@/core/supabase';

import * as passkeys from '../../data/passkeys';

const log = createLogger('AuthStore');

/**
 * How long session restore may hold the launch screen, and sign-out wait for auth-js.
 *
 * Offline with an expired access token, auth-js retries the refresh with backoff for 30 s before
 * it gives up, and everything that needs the session waits for that. The answer is available
 * locally in milliseconds, so the wait is capped and the retries finish in the background. Long on
 * purpose: Supabase's free tier is slow, and a launch wrongly marked unverified costs more than a
 * moment of launch screen.
 */
export const SESSION_BOUND_MS = 4000;

/**
 * The stored session's user, read without auth-js so a failed refresh does not cost the user.
 * Needs a user id (keys the offline caches) and a refresh token (proves auth-js can still revive
 * the session); anything else counts as no session.
 */
async function readStoredUser(): Promise<User | null> {
  // A read that fails is thrown on: "could not be read" is not "signed out", and the caller then
  // forgets nothing of the account (#100). Only a value that is no session counts as none.
  const stored = await authStorage.getItem(sessionKey);
  try {
    const session = stored ? (JSON.parse(stored) as { user?: User; refresh_token?: string }) : null;
    return session?.user?.id && session.refresh_token ? session.user : null;
  } catch {
    return null;
  }
}

/**
 * The code signed in. `passwordError`: why the password chosen on Create account did not stick, so
 * the screen can say which rule it broke.
 */
export type VerifyResult = { passwordError?: Error };
/** For the Passkeys sheet, which reaches the data layer only through this store. */
export type PasskeyItem = passkeys.PasskeyItem;

type AuthState = {
  user: User | null;
  /** Session restore has not settled yet; the launch screen stays. */
  isLoading: boolean;
  /** The running restore, so a second `initialize` joins it instead of starting another. */
  restoring?: Promise<void>;
  /**
   * The password chosen on Create account, set once a code for that address is verified; replaced
   * by the next `signUp`, dropped on sign-out. Memory only: never stored, never in a route.
   */
  pendingPassword?: { email: string; password: string };
  /**
   * The email as typed on Sign in, memory only: back to the start screen and in again still finds
   * it there. Dropped on sign-out, so the next sign-in starts empty, as before.
   */
  typedEmail?: string;
  /**
   * When the user last proved who they are in this app session: a code, a password or a passkey
   * just accepted (never a restored session). A password may be set without another code shortly
   * after; memory only, so a relaunched app always asks.
   */
  provenAt?: number;
  initialize: () => Promise<void>;
  /** A code sign-in: a password kept by an abandoned Create account is never set. */
  sendEmailOtp: (email: string) => Promise<void>;
  /** The code screen's Resend: continues the flow that opened it, account creation included. */
  resendEmailOtp: (email: string) => Promise<void>;
  verifyOtp: (email: string, token: string) => Promise<VerifyResult>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  /** Sends the code as a code sign-in does (creating the account if there is none). */
  signUp: (email: string, password: string) => Promise<void>;
  signInWithPasskey: () => Promise<void>;
  /**
   * Sets the password; with `code` (the one `sendPasswordCode` emailed) only once the server has
   * accepted that code, so whoever sets it proved they read the account's email, not just that
   * they hold an unlocked phone.
   */
  setPassword: (password: string, code?: string) => Promise<void>;
  /** Emails a code that confirms a password change. */
  sendPasswordCode: () => Promise<void>;
  listPasskeys: () => Promise<PasskeyItem[]>;
  addPasskey: () => Promise<void>;
  deletePasskey: (id: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Reloads the user from the server (after a phone change or its removal). */
  refreshUser: () => Promise<void>;
};

/** When this app session last sent a code to each address. A page reload starts with none. */
const codeSentAt = new Map<string, number>();

/** The time (ms) this session last sent a code to `email`, or 0: the code screen's cooldown and copy. */
export function lastCodeSentAt(email: string): number {
  return codeSentAt.get(email) ?? 0;
}

async function requestCode(email: string) {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    // The email hook writes the mail in this language; existing users keep theirs.
    options: { data: { locale: i18n.language.split('-')[0] } },
  });
  if (error) throw error;
  codeSentAt.set(email, Date.now());
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  user: null,
  isLoading: true,

  initialize: () => {
    const running = get().restoring;
    if (running) return running;
    const restoring = (async () => {
      let user: User | null = null;
      let certain = false;
      try {
        // A prewarmed launch waits here until the user opens the app; only then does the bound run.
        await storageReady;
        const pending = supabase.auth.getSession();
        // Whatever the refresh decides later still arrives through the listener below: success as
        // TOKEN_REFRESHED, a permanent failure as SIGNED_OUT. The race only shortens the wait.
        void pending.catch(() => {});
        const result = await bounded(pending, SESSION_BOUND_MS);
        user = result === 'timeout' ? null : (result.data.session?.user ?? null);
        const retryable = result === 'timeout' || isAuthRetryableFetchError(result.error);

        // No session, but maybe only because the refresh was unreachable: the stored session is
        // intact and auth-js revives it later. Booting signed out would lock an offline user
        // behind a form that needs the network. A permanent failure (revoked, invalid) signs out.
        if (!user && retryable) {
          user = await readStoredUser();
          if (user) {
            sessionTrust.setState({ unverified: true });
            log.info('Adopted the stored session: the refresh is unreachable', { userId: user.id });
          }
        }
        certain = true;
      } catch (error) {
        log.error('Session restore failed; starting signed out', error);
      } finally {
        set({ user, isLoading: false });
      }
      // Signed out, and not because the session could not be read: whoever was signed in when
      // the app last ran (a session revoked or run out meanwhile) leaves nothing on the device.
      if (certain && !user) forgetAccounts();
      // The stored session carries the user as it was at sign-in: a phone verified or changed
      // since (another device, the PWA) shows only after a refresh. Best effort, in the background.
      if (user && !sessionTrust.getState().unverified) {
        get()
          .refreshUser()
          .catch((error: unknown) => log.info('Could not refresh the user', { error }));
      }

      supabase.auth.onAuthStateChange((event, session) => {
        // A delivered session settles it: signed in, verified.
        if (session) {
          set({ user: session.user });
          sessionTrust.setState({ unverified: false });
        } else if (event === 'SIGNED_OUT') {
          // Only an explicit sign-out or a permanent refresh failure emits this.
          set({ user: null });
          sessionTrust.setState({ unverified: false });
        }
        // Every other empty event is transient: auth-js replays the session load to each new
        // listener, and offline that load fails again. Taking it at face value would sign out
        // the adopted session.
      });
    })();
    set({ restoring });
    return restoring;
  },

  sendEmailOtp: async (email) => {
    set({ pendingPassword: undefined });
    await requestCode(email);
  },

  resendEmailOtp: (email) => requestCode(email),

  verifyOtp: async (email, token) => {
    const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
    if (error) throw error;
    set({ provenAt: Date.now() });
    const pending = get().pendingPassword;
    if (pending?.email !== email) return {};
    set({ pendingPassword: undefined });
    // Only now, with the address proven: the session has arrived, so this changes that account.
    const { error: passwordError } = await supabase.auth.updateUser({ password: pending.password });
    if (!passwordError || passwordError.code === 'same_password') return {};
    log.warn('The password chosen on Create account was not saved', passwordError);
    return { passwordError };
  },

  signInWithPassword: async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    set({ provenAt: Date.now() });
  },

  // Not Supabase's `signUp`: it answers an address that has an account differently (owner,
  // 2026-11-08: the screen must not tell). The code proves the address for new and existing
  // accounts alike, and the password follows in `verifyOtp`.
  signUp: async (email, password) => {
    set({ pendingPassword: undefined });
    await requestCode(email);
    set({ pendingPassword: { email, password } });
  },

  signInWithPasskey: async () => {
    await passkeys.signInWithPasskey();
    set({ provenAt: Date.now() });
  },

  // The code is checked as a sign-in code of the same account, not as Supabase's reauthentication
  // nonce: the server reads that nonce only on sessions older than a day and takes any digits on a
  // newer one. A wrong code fails here, before the password changes. The server's own rule (secure
  // password change) still guards a direct request on an older session.
  setPassword: async (password, code) => {
    const email = get().user?.email;
    if (code && email) {
      const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
      if (error) throw error;
      set({ provenAt: Date.now() });
    }
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
  },

  sendPasswordCode: async () => {
    const email = get().user?.email;
    if (!email) throw new Error('No email address to send the code to');
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    if (error) throw error;
    // The same mail as a sign-in code: the code screen's cooldown counts it too.
    codeSentAt.set(email, Date.now());
  },

  listPasskeys: () => passkeys.listPasskeys(),
  addPasskey: () => passkeys.addPasskey(),
  deletePasskey: (id) => passkeys.deletePasskey(id),

  refreshUser: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    // Only while still signed in as that user: a sign-out meanwhile wins.
    if (data.user && get().user?.id === data.user.id) set({ user: data.user });
  },

  /**
   * Shows sign-in at once and never throws: it is the one way out of an unverified session, and it
   * has to work offline. auth-js deletes the local session before it asks the server to revoke
   * it, but offline right after launch it first waits out its startup refresh (up to 30 s). So the
   * call is bounded, and the stored session is deleted here in any case, so the next launch cannot
   * adopt it.
   */
  signOut: async () => {
    set({ user: null, pendingPassword: undefined, typedEmail: undefined, provenAt: undefined });
    sessionTrust.setState({ unverified: false });
    const result = await bounded(
      supabase.auth.signOut({ scope: 'local' }).catch((error: unknown) => ({ error })),
      SESSION_BOUND_MS,
    );
    if (result === 'timeout' || result.error) {
      log.warn('Sign-out did not reach the server; the local session is deleted anyway');
    }
    try {
      await authStorage.removeItem(sessionKey);
    } catch (error) {
      log.error('Could not delete the stored session', error);
    }
  },
}));

// `core/` (the offline outbox) needs the signed-in user's id and may not import this feature, so
// the store mirrors it into `sessionUser`, as it does for `sessionTrust`.
useAuthStore.subscribe((state) => {
  const id = state.user?.id ?? null;
  if (sessionUser.getState().id !== id) sessionUser.setState({ id });
});

/** Whether this device offers passkeys (iOS with a passkey provider): screens read it here. */
export { passkeysSupported } from '@/features/auth/data/passkeys';
