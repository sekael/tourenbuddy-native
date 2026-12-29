import type { z } from 'zod';
import type { userProfileSchema } from '@/features/user/data/models/user-profile-schema';

/** Domain entity for a user profile. */
export type UserProfile = z.infer<typeof userProfileSchema>;

/**
 * What a name field takes. The database refuses more than 200 characters
 * (`user_profile_text_size_check`): others load the name with a request or a friendship (#100).
 */
export const PROFILE_NAME_MAX_LENGTH = 100;

/** Returns true when all required profile fields are filled. */
export function isProfileComplete(profile: Pick<UserProfile, 'firstName' | 'lastName'>): boolean {
  return profile.firstName !== null && profile.lastName !== null;
}
