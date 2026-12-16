import { z } from 'zod';

import { TOUR_TYPE_VALUES, type TourType } from '@/features/tours/data/models/tour-type';

const isTourType = (value: string): value is TourType =>
  (TOUR_TYPE_VALUES as readonly string[]).includes(value);

/**
 * Raw row from Supabase `user_availability`. `date` is a Postgres `date`,
 * serialized as a `YYYY-MM-DD` string — the same shape the calendar uses to key
 * days (`dayKey`), so we keep it as a string rather than a `Date` to avoid a
 * timezone round-trip. `tour_types` are the activities the user would like to do
 * that day (#34): a key a newer build added is dropped, not an error.
 */
export const availabilityRowSchema = z.object({
  user_id: z.string().guid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tour_types: z
    .array(z.string())
    .nullish()
    .transform((types) => (types ?? []).filter(isTourType)),
});

export type AvailabilityRow = z.infer<typeof availabilityRowSchema>;

/** One of the user's own free days and the activities they'd like to do on it. */
export type AvailableDay = { date: string; tourTypes: TourType[] };
