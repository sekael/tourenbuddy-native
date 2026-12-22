import { sessionTrust } from '@/core/auth/session-trust';
import { sessionUser } from '@/core/auth/session-user';
import { connectivity } from '@/core/offline/online';
import { offlineSignals } from '@/core/offline/signals';
import { UserProfileRepositoryImpl } from '@/features/user/data/repositories/user-profile-repository-impl';
import type { UserProfile } from '@/features/user/domain/entities/user-profile';
import {
  saveSetting,
  useUserProfileStore,
} from '@/features/user/presentation/stores/user-profile-store';

// #88 follow-up: a limit set on a server without its column sprang back to the default without a
// word, and a slow server made a slider spring back until it answered.
jest.mock('@/features/user/data/repositories/user-profile-repository-impl');
const repo = UserProfileRepositoryImpl.prototype as jest.Mocked<UserProfileRepositoryImpl>;

const saved = {
  id: 'me',
  pace: 1,
  recommendationLimits: null,
  updatedAt: '2026-12-21T10:00:00Z',
} as UserProfile;
const never = { splitboarding: { snowfall: { caution: null, bad: null } } };

function answer<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  jest.clearAllMocks();
  connectivity.setState({ online: true });
  sessionTrust.setState({ unverified: false });
  sessionUser.setState({ id: 'me' });
  useUserProfileStore.setState({ profile: saved });
  offlineSignals.setState({ offlineWriteError: null });
  repo.getUserById.mockResolvedValue(saved);
});

it('should show a changed setting at once, before the server answers', async () => {
  const server = answer<UserProfile>();
  repo.upsertProfile.mockReturnValue(server.promise);

  const saving = saveSetting({ recommendationLimits: never });

  expect(useUserProfileStore.getState().profile?.recommendationLimits).toEqual(never);
  server.resolve({ ...saved, recommendationLimits: never, updatedAt: '2026-12-21T10:01:00Z' });
  await saving;
  expect(useUserProfileStore.getState().profile?.recommendationLimits).toEqual(never);
  expect(offlineSignals.getState().offlineWriteError).toBeNull();
});

it('should say a refused setting was not saved and show it as it was', async () => {
  repo.upsertProfile.mockRejectedValue(
    new Error("Could not find the 'recommendation_limits' column of 'user_profile'"),
  );

  await saveSetting({ recommendationLimits: never });

  expect(useUserProfileStore.getState().profile).toEqual(saved);
  expect(offlineSignals.getState().offlineWriteError).toBe('offline.writeError.notSaved');
});

it('should still reject for callers that show their own error (a name form)', async () => {
  repo.upsertProfile.mockRejectedValue(new Error('refused'));

  await expect(useUserProfileStore.getState().updateProfile({ firstName: 'Anna' })).rejects.toThrow(
    'refused',
  );
  expect(useUserProfileStore.getState().profile).toEqual(saved);
  expect(offlineSignals.getState().offlineWriteError).toBeNull();
});

it('should keep two quick changes: an older answer never shows over the newer change', async () => {
  const first = answer<UserProfile>();
  const second = answer<UserProfile>();
  repo.upsertProfile.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const both = {
    splitboarding: { snowfall: { caution: null, bad: null }, gusts: { caution: 35, bad: 55 } },
  };

  const one = saveSetting({ recommendationLimits: never });
  const two = saveSetting({ recommendationLimits: both });
  // The second change was made on top of the first.
  expect(repo.upsertProfile.mock.calls[1]![0].recommendationLimits).toEqual(both);

  first.resolve({ ...saved, recommendationLimits: never });
  await one;
  expect(useUserProfileStore.getState().profile?.recommendationLimits).toEqual(both);
  second.resolve({ ...saved, recommendationLimits: both });
  await two;
  expect(useUserProfileStore.getState().profile?.recommendationLimits).toEqual(both);
});

it('should not let a reload while a change is out put the old value back', async () => {
  const server = answer<UserProfile>();
  repo.upsertProfile.mockReturnValue(server.promise);
  const saving = saveSetting({ recommendationLimits: never });

  await useUserProfileStore.getState().loadProfile();

  expect(useUserProfileStore.getState().profile?.recommendationLimits).toEqual(never);
  server.resolve({ ...saved, recommendationLimits: never });
  await saving;
});

it('should keep two quick changes made offline: the second builds on the first', async () => {
  connectivity.setState({ online: false });

  const one = saveSetting({ recommendationLimits: never });
  const two = saveSetting({ pace: 1.2 });
  await Promise.all([one, two]);

  expect(useUserProfileStore.getState().profile).toMatchObject({
    recommendationLimits: never,
    pace: 1.2,
  });
  expect(repo.upsertProfile).not.toHaveBeenCalled();
});
