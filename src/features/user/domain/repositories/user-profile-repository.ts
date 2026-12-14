import type { LocalFile } from '@/core/files';
import type { Avatar } from '@/features/user/domain/entities/avatar';
import type { UserProfile } from '@/features/user/domain/entities/user-profile';

/** Abstract repository interface for user profile data operations. */
export interface UserProfileRepository {
  getUserById: (userId: string) => Promise<UserProfile | null>;
  upsertProfile: (profile: UserProfile) => Promise<UserProfile>;
  /** Current server `updated_at`, or null if the row is gone — the LWW read (DC5). */
  getProfileUpdatedAt: (id: string) => Promise<string | null>;
  /** Deletes the signed-in account with all its data and files (change: add-native-backend). */
  deleteAccount: () => Promise<void>;
  /** Uploads a profile picture (a 256 px JPEG) under a new path; returns the path. */
  uploadAvatar: (userId: string, file: Blob | LocalFile) => Promise<string>;
  /** Deletes a picture that is no longer the profile's; failures are ignored. */
  deleteAvatarFile: (path: string) => Promise<void>;
  /** A short-lived URL to download a picture the caller may see. */
  getAvatarUrl: (path: string) => Promise<string>;
  /** The avatars of the given users the caller may see (friends, pending senders). */
  getAvatarsByUserIds: (userIds: string[]) => Promise<Map<string, Avatar>>;
}
