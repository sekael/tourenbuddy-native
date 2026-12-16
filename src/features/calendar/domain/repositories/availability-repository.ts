import type { AvailabilityRow, AvailableDay } from '@/features/calendar/data/models/availability';
import type { TourType } from '@/features/tours/data/models/tour-type';

/**
 * Availability persistence. Days are `dayKey` strings (`YYYY-MM-DD`).
 */
export interface AvailabilityRepository {
  /** Own available days from `fromDate` (inclusive) onward, with their preferences. */
  listOwnFrom: (fromDate: string) => Promise<AvailableDay[]>;
  /**
   * Atomically insert `added` days, delete `removed` days and set the preferences of the days
   * `types` names, for the caller.
   */
  save: (added: string[], removed: string[], types: Record<string, TourType[]>) => Promise<void>;
  /**
   * Accepted friends' available days from `fromDate` onward, as `(user_id, date, tour_types)`
   * rows. Own rows are excluded; friend-SELECT RLS (#244) scopes the rest.
   */
  listFriendsFrom: (fromDate: string) => Promise<AvailabilityRow[]>;
}
