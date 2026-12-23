import { z } from 'zod';

import { tourTypeSchema } from '@/features/tours/data/models/tour-type';

import { LIMIT_KEYS, type LimitOverrides, type Limits } from '../domain/limits';

const end = z.number().finite().nullable();
const limitSchema = z.object({ caution: end, bad: end });
const keySchema = z.enum(LIMIT_KEYS);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A user's thresholds as the profile stores them, entry by entry: one it can't read (an activity or
 * factor of a newer app, or a damaged value) counts as unset, and the rest still hold.
 */
// ponytail: an older app saving drops the entries it can't read; merge into the stored object if
// activities or factors are ever added.
export function parseLimits(value: unknown): LimitOverrides {
  const out: LimitOverrides = {};
  if (!isObject(value)) return out;
  for (const [type, factors] of Object.entries(value)) {
    const activity = tourTypeSchema.safeParse(type);
    if (!activity.success || !isObject(factors)) continue;
    const own: Limits = {};
    for (const [key, limit] of Object.entries(factors)) {
      const factor = keySchema.safeParse(key);
      const parsed = limitSchema.safeParse(limit);
      if (factor.success && parsed.success) own[factor.data] = parsed.data;
    }
    if (Object.keys(own).length) out[activity.data] = own;
  }
  return out;
}
