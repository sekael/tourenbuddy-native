import { useMemo } from 'react';

import { useUserProfileStore } from '@/features/user/presentation/stores/user-profile-store';

import { parseLimits } from '../data/limits-schema';
import type { LimitOverrides } from '../domain/limits';

/** The user's own recommendation thresholds (#88), from their profile: synced to every device. */
export function useLimitOverrides(): LimitOverrides {
  const stored = useUserProfileStore((s) => s.profile?.recommendationLimits);
  return useMemo(() => parseLimits(stored), [stored]);
}

/** Saves them to the profile (offline, once back online). An empty set: the defaults again. */
export const saveLimitOverrides = (next: LimitOverrides) =>
  useUserProfileStore.getState().updateProfile({ recommendationLimits: next });
