import { create } from 'zustand';

import { sessionUser } from '@/core/auth/session-user';
import { InvalidPhoneNumberError, PhoneAlreadyRegisteredError } from '@/core/exceptions';
import type { LocalFile } from '@/core/files';
import i18n from '@/core/i18n';
import { createLogger } from '@/core/logging/logger';
import { cachedLoad } from '@/core/offline/cached-load';
import { cacheLocalFile } from '@/core/offline/file-cache';
import { mutate } from '@/core/offline/mutate';
import { flushThenRefetch, PermanentReplayError, registerReplay } from '@/core/offline/replay';
import { offlineSignals } from '@/core/offline/signals';
import { forgetUser, type WriteQueueEntry } from '@/core/offline/write-queue';
import { subscribeRealtime } from '@/core/realtime/subscribe';
import { supabase } from '@/core/supabase';
import { normalizePhone } from '@/core/utils/phone-normalize';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import { UserProfileRepositoryImpl } from '@/features/user/data/repositories/user-profile-repository-impl';
import type { UserProfile } from '@/features/user/domain/entities/user-profile';

import { isLater, rememberLater } from './onboarding-later';

/**
 * The signed-in user's profile (user-profile), ported from the PWA's store: hydrate from the
 * cache, create the row on first load, every edit through `mutate()` (queued offline, last write
 * wins on replay), phone verification through auth, account deletion through the Worker. The app's
 * language follows the device (iOS sets it per app in Settings); the profile's `locale` follows it
 * for the server's emails and pushes (`syncLocale`), never read to switch the app.
 */
const log = createLogger('UserProfileStore');
const repository = new UserProfileRepositoryImpl();

type State = {
  profile: UserProfile | null;
  isLoading: boolean;
  error: string | null;
  /** The name step was put off («Später») on this device: not asked again at sign-in. */
  nameSkipped: boolean;
  /** The welcome's tour was put off («Überspringen») on this device: not offered at sign-in. */
  welcomeSkipped: boolean;
  start: () => void;
  clear: () => void;
  loadProfile: () => Promise<void>;
  updateProfile: (fields: Partial<Omit<UserProfile, 'id'>>) => Promise<unknown>;
  setLocale: (code: string) => Promise<void>;
  checkPhoneAvailability: (phone: string) => Promise<void>;
  sendPhoneVerification: (phone: string) => Promise<void>;
  verifyPhone: (phone: string, token: string) => Promise<void>;
  deletePhone: () => Promise<unknown>;
  /** Deletes the account (online only). True on success; the caller signs out. */
  deleteAccount: () => Promise<boolean>;
  /** A new profile picture (#90), a 256 px JPEG: uploaded (online only), then the profile's. */
  setAvatarPhoto: (file: Blob | LocalFile) => Promise<void>;
  /** An emoji in place of a picture. */
  setAvatarEmoji: (emoji: string) => Promise<void>;
  /** Back to the initials. */
  removeAvatar: () => Promise<void>;
  skipOnboarding: () => void;
  skipTourAtSignIn: () => void;
  dismissTourAtSignIn: () => Promise<void>;
  saveTourStep: (n: number) => Promise<void>;
  dismissCalendarTour: () => Promise<void>;
  /** The web's calendar feature notice (the PWA's), shown once at sign-in. */
  dismissCalendarFeatureNotice: () => Promise<void>;
};

const uid = () => sessionUser.getState().id;
let unsubscribe: (() => void) | null = null;
// Edits on their way to the server, and the newest one's number: a load or an older edit's answer
// arriving meanwhile would show the profile without the edits still out (#88 follow-up).
let pendingWrites = 0;
let lastWrite = 0;

registerReplay('profile', async (entry: WriteQueueEntry) => {
  const desired = entry.payload as UserProfile;
  const serverTs = await repository.getProfileUpdatedAt(entry.entityId);
  if (serverTs === null) throw new PermanentReplayError('profile row is gone');
  if (entry.baseUpdatedAt && new Date(serverTs) > new Date(entry.baseUpdatedAt)) {
    throw new PermanentReplayError('profile changed on the server since this edit (LWW loser)');
  }
  await repository.upsertProfile(desired);
});

function e164(phone: string): string {
  const result = normalizePhone(phone);
  if (!result.ok) throw new InvalidPhoneNumberError();
  return result.e164;
}

export const useUserProfileStore = create<State>()((set, get) => {
  /** Writes straight through (online), for the onboarding flags that need no queue. */
  async function persist(fields: Partial<Omit<UserProfile, 'id'>>) {
    const me = uid();
    const current = get().profile;
    if (!me || !current) return;
    const updated = await repository.upsertProfile({ ...current, ...fields, id: me });
    if (uid() === me) set({ profile: updated });
  }

  return {
    profile: null,
    isLoading: false,
    error: null,
    nameSkipped: false,
    welcomeSkipped: false,

    start: () => {
      const me = uid();
      if (!me || unsubscribe) return;
      set({ nameSkipped: isLater(me, 'name'), welcomeSkipped: isLater(me, 'welcome') });
      unsubscribe = subscribeRealtime({
        topic: `user-profile:${me}`,
        postgres: [{ event: '*', table: 'user_profile', filter: `id=eq.${me}` }],
        onChange: () => void get().loadProfile(),
        onSubscribed: () => void flushThenRefetch(get().loadProfile),
      });
      void get().loadProfile();
    },

    clear: () => {
      unsubscribe?.();
      unsubscribe = null;
      set({
        profile: null,
        error: null,
        isLoading: false,
        nameSkipped: false,
        welcomeSkipped: false,
      });
    },

    loadProfile: async () => {
      const me = uid();
      if (!me) return;
      set({ isLoading: true, error: null });
      try {
        await cachedLoad<UserProfile[]>(
          `profile:${me}`,
          async () => {
            const existing = await repository.getUserById(me);
            return [
              existing ??
                (await repository.upsertProfile({
                  id: me,
                  firstName: null,
                  lastName: null,
                  locale: null,
                  onboardingTourShowAtSignIn: true,
                  onboardingTourLastStep: 0,
                  calendarTourShowOnFirstOpen: true,
                  calendarFeatureNoticeShowAtSignIn: false,
                  pace: 1,
                  avatarPath: null,
                  avatarEmoji: null,
                  updatedAt: null,
                })),
            ];
          },
          (rows) => {
            if (uid() === me && pendingWrites === 0) set({ profile: rows[0] ?? null });
          },
        );
      } catch (err) {
        set({ error: err instanceof Error ? err.message : 'Failed to load profile' });
        log.error('Failed to load user profile', err);
      } finally {
        set({ isLoading: false });
      }
    },

    updateProfile: async (fields) => {
      const me = uid();
      const current = get().profile;
      if (!me || !current) return;
      const desired = { ...current, ...fields, id: me };
      // Shown at once, before anything is awaited: the server can take seconds to answer (a slider
      // or a limit sprang back to its old value until then, #88 follow-up), and a second change
      // made meanwhile, online or queued offline, builds on this one instead of dropping it.
      const write = ++lastWrite;
      const newest = () => uid() === me && write === lastWrite;
      pendingWrites += 1;
      set({ profile: desired });
      try {
        const outcome = await mutate<UserProfile>({
          run: async () => {
            const updated = await repository.upsertProfile(desired);
            if (newest()) set({ profile: updated });
          },
          intent: {
            entityId: me,
            kind: 'profile',
            op: 'update',
            payload: desired,
            baseSnapshot: current,
            baseUpdatedAt: current.updatedAt ?? undefined,
          },
          cacheKey: `profile:${me}`,
          current: [current],
          apply: () => [desired],
          assign: (rows) => {
            if (newest()) set({ profile: rows[0] ?? null });
          },
        });
        // Refused (the web offline: it has no outbox) or not stored: the profile as it was.
        if (outcome.failed && newest()) set({ profile: current });
        return outcome;
      } catch (error) {
        // Not saved: the profile as it was, never the edit as if it had stuck.
        if (newest()) set({ profile: current });
        throw error;
      } finally {
        pendingWrites -= 1;
        // An older edit answered last: the server may hold either, so show what it holds.
        if (uid() === me && pendingWrites === 0 && write !== lastWrite) void get().loadProfile();
      }
    },

    setLocale: async (code) => {
      const current = get().profile;
      if (!current || current.locale === code) return;
      await get()
        .updateProfile({ locale: code as UserProfile['locale'] })
        .catch(() => {});
    },

    checkPhoneAvailability: async (phone) => {
      const { data: taken } = await supabase.rpc('is_phone_registered', { p_phone: e164(phone) });
      if (taken) throw new PhoneAlreadyRegisteredError();
    },

    sendPhoneVerification: async (phone) => {
      const { error } = await supabase.auth.updateUser({ phone: e164(phone) });
      if (error) {
        if (/already|exists|registered|in use/i.test(error.message)) {
          throw new PhoneAlreadyRegisteredError();
        }
        throw new Error(error.message);
      }
    },

    verifyPhone: async (phone, token) => {
      const result = normalizePhone(phone);
      const { error } = await supabase.auth.verifyOtp({
        phone: result.ok ? result.e164 : phone,
        token,
        type: 'phone_change',
      });
      if (error) throw new Error(error.message);
      await useAuthStore.getState().refreshUser();
    },

    deletePhone: () =>
      mutate(async () => {
        set({ error: null });
        const { error } = await supabase.rpc('delete_own_phone');
        if (error) {
          set({ error: error.message });
          throw new Error(error.message);
        }
        await useAuthStore.getState().refreshUser();
      }),

    deleteAccount: async () => {
      const me = uid();
      set({ error: null });
      try {
        await repository.deleteAccount();
        if (me) await forgetUser(me).catch((e) => log.warn('Could not drop queued writes', e));
        return true;
      } catch (err) {
        log.error('Account deletion failed', err);
        set({ error: (err as Error).message });
        return false;
      }
    },

    setAvatarPhoto: async (file) => {
      const me = uid();
      const old = get().profile?.avatarPath;
      if (!me || !get().profile) return;
      const path = await repository.uploadAvatar(me, file);
      // The bytes just picked: the picture shows at once, and offline, with no download.
      if ('uri' in file) cacheLocalFile(path, file.uri);
      try {
        await get().updateProfile({ avatarPath: path, avatarEmoji: null });
      } catch (error) {
        void repository.deleteAvatarFile(path);
        throw error;
      }
      if (old) void repository.deleteAvatarFile(old);
    },

    setAvatarEmoji: async (emoji) => {
      const old = get().profile?.avatarPath;
      await get().updateProfile({ avatarPath: null, avatarEmoji: emoji });
      // ponytail: offline, the old picture stays in storage until the account goes.
      if (old) void repository.deleteAvatarFile(old);
    },

    removeAvatar: async () => {
      const old = get().profile?.avatarPath;
      await get().updateProfile({ avatarPath: null, avatarEmoji: null });
      if (old) void repository.deleteAvatarFile(old);
    },

    skipOnboarding: () => {
      const me = uid();
      if (me) rememberLater(me, 'name');
      set({ nameSkipped: true });
    },
    skipTourAtSignIn: () => {
      const me = uid();
      if (me) rememberLater(me, 'welcome');
      set({ welcomeSkipped: true });
    },
    dismissTourAtSignIn: () =>
      persist({ onboardingTourShowAtSignIn: false }).catch((e) =>
        log.error('Failed to dismiss the guided tour at sign-in', e),
      ),
    saveTourStep: (n) =>
      persist({ onboardingTourLastStep: n }).catch((e) =>
        log.error('Failed to persist the guided tour step', e),
      ),
    dismissCalendarTour: () =>
      persist({ calendarTourShowOnFirstOpen: false }).catch((e) =>
        log.error('Failed to dismiss the calendar tour', e),
      ),
    dismissCalendarFeatureNotice: () =>
      persist({ calendarFeatureNoticeShowAtSignIn: false }).catch((e) =>
        log.error('Failed to dismiss the calendar feature notice', e),
      ),
  };
});

/**
 * The app's language (iOS sets it per app, in Settings) into the profile, where the Worker reads
 * it for push and email copy, and into the session's metadata, where the email-code hook reads it:
 * what the PWA's language switch writes. Once per change, when the profile is there to compare.
 */
function syncLocale() {
  const profile = useUserProfileStore.getState().profile;
  const code = i18n.language;
  if (!profile || profile.locale === code) return;
  // One try per account and language. A write the server refuses puts the old value back, which
  // read as a change and tried again at once, without end: hundreds of requests a second to the
  // database and to auth for as long as it refused (#100). The next launch tries again.
  const attempt = `${profile.id}:${code}`;
  if (attempt === attempted) return;
  attempted = attempt;
  void useUserProfileStore.getState().setLocale(code);
  void supabase.auth
    .updateUser({ data: { locale: code.split('-')[0] } })
    .then(({ error }) => error && log.warn('Could not save the language for email codes', error))
    .catch((error: unknown) => log.warn('Could not save the language for email codes', error));
}
let attempted: string | null = null;
i18n.on('languageChanged', syncLocale);
useUserProfileStore.subscribe((state, previous) => {
  if (!state.profile) attempted = null;
  else if (state.profile.locale !== previous.profile?.locale) syncLocale();
});

/**
 * A setting saved as it changes (the pace, a recommendation limit): it shows at once, and when the
 * server refuses it the app says so and shows the value as it was (#88 follow-up: a limit set on a
 * server without its column sprang back without a word).
 */
export function saveSetting(fields: Partial<Omit<UserProfile, 'id'>>): Promise<void> {
  return useUserProfileStore
    .getState()
    .updateProfile(fields)
    .then(
      () => undefined,
      (error: unknown) => {
        log.warn('Setting not saved', error);
        offlineSignals.setState({ offlineWriteError: 'offline.writeError.notSaved' });
      },
    );
}

/** The user's pace factor (0.5–1.5) for estimated times; 1 until the profile loads. */
export const usePace = () => useUserProfileStore((s) => s.profile?.pace ?? 1);
