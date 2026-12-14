import { sessionUser } from '@/core/auth/session-user';
import { loadCachedFile } from '@/core/offline/file-cache';
import { UserProfileRepositoryImpl } from '@/features/user/data/repositories/user-profile-repository-impl';
import type { Avatar } from '@/features/user/domain/entities/avatar';
import type { UserProfile } from '@/features/user/domain/entities/user-profile';
import { useAvatarsStore } from '@/features/user/presentation/stores/avatars-store';
import { useUserProfileStore } from '@/features/user/presentation/stores/user-profile-store';

// The repository and the file cache stand in for Supabase and the disk (#90).
jest.mock('@/features/user/data/repositories/user-profile-repository-impl');
jest.mock('@/core/offline/file-cache', () => ({
  loadCachedFile: jest.fn(async (key: string) => `file:///cache/${key}`),
  cacheLocalFile: jest.fn(),
}));

const repo = UserProfileRepositoryImpl.prototype as jest.Mocked<UserProfileRepositoryImpl>;
const flush = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  jest.clearAllMocks();
  useAvatarsStore.getState().clear();
});

describe('avatars of other users', () => {
  it('should ask for each user once, remembering those without an avatar too', async () => {
    repo.getAvatarsByUserIds.mockResolvedValue(new Map([['a', { path: 'a/1.jpg', emoji: null }]]));

    useAvatarsStore.getState().ensure(['a', 'b', 'a']);
    await flush();
    useAvatarsStore.getState().ensure(['a', 'b']);

    expect(repo.getAvatarsByUserIds).toHaveBeenCalledTimes(1);
    expect(repo.getAvatarsByUserIds).toHaveBeenCalledWith(['a', 'b']);
    expect(useAvatarsStore.getState().byUser).toEqual({
      a: { path: 'a/1.jpg', emoji: null },
      b: null,
    });
  });

  it('should ask again after a failed lookup (offline)', async () => {
    repo.getAvatarsByUserIds.mockRejectedValueOnce(new Error('Network request failed'));
    useAvatarsStore.getState().ensure(['a']);
    await flush();

    repo.getAvatarsByUserIds.mockResolvedValue(new Map([['a', { path: null, emoji: '⛷️' }]]));
    useAvatarsStore.getState().ensure(['a']);
    await flush();

    expect(useAvatarsStore.getState().byUser.a).toEqual({ path: null, emoji: '⛷️' });
  });

  it('should drop an answer that arrives after sign-out', async () => {
    let answer: (value: Map<string, Avatar>) => void = () => {};
    repo.getAvatarsByUserIds.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    useAvatarsStore.getState().ensure(['a']);

    useAvatarsStore.getState().clear();
    answer(new Map([['a', { path: null, emoji: '⛷️' }]]));
    await flush();

    expect(useAvatarsStore.getState().byUser).toEqual({});
  });

  it('should download a picture once and keep its local file', async () => {
    useAvatarsStore.getState().resolve('a/1.jpg');
    useAvatarsStore.getState().resolve('a/1.jpg');
    await flush();

    expect(loadCachedFile).toHaveBeenCalledTimes(1);
    expect(useAvatarsStore.getState().uris['a/1.jpg']).toBe('file:///cache/a/1.jpg');
  });
});

describe('the own avatar', () => {
  const updateProfile = jest.fn(async (_: Partial<UserProfile>) => {});
  const photo = { uri: 'file:///picked.jpg', name: 'picked.jpg', type: 'image/jpeg', size: 9 };

  beforeEach(() => {
    sessionUser.setState({ id: 'me' });
    useUserProfileStore.setState({
      profile: { id: 'me', avatarPath: 'me/old.jpg', avatarEmoji: null } as UserProfile,
      updateProfile,
    });
    repo.uploadAvatar.mockResolvedValue('me/new.jpg');
  });

  it('should point the profile at a new picture, then delete the old one', async () => {
    await useUserProfileStore.getState().setAvatarPhoto(photo);

    expect(updateProfile).toHaveBeenCalledWith({ avatarPath: 'me/new.jpg', avatarEmoji: null });
    expect(repo.deleteAvatarFile).toHaveBeenCalledWith('me/old.jpg');
    expect(repo.deleteAvatarFile).not.toHaveBeenCalledWith('me/new.jpg');
  });

  it('should delete the uploaded picture and keep the old one when the profile is not saved', async () => {
    updateProfile.mockRejectedValueOnce(new Error('offline'));

    await expect(useUserProfileStore.getState().setAvatarPhoto(photo)).rejects.toThrow('offline');

    expect(repo.deleteAvatarFile).toHaveBeenCalledWith('me/new.jpg');
    expect(repo.deleteAvatarFile).not.toHaveBeenCalledWith('me/old.jpg');
  });

  it('should take an emoji in place of the picture, deleting the picture', async () => {
    await useUserProfileStore.getState().setAvatarEmoji('🏔️');

    expect(updateProfile).toHaveBeenCalledWith({ avatarPath: null, avatarEmoji: '🏔️' });
    expect(repo.deleteAvatarFile).toHaveBeenCalledWith('me/old.jpg');
  });
});
