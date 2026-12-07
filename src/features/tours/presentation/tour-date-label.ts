import type { Tour } from '@/features/tours/domain/entities/tour';

type Format = (date: Date, options?: Intl.DateTimeFormatOptions) => string;
type FormatRange = (start: Date, end: Date, options?: Intl.DateTimeFormatOptions) => string;

/**
 * A list row's date (tour-list-view), native and web: one day with its weekday; a multi-day tour
 * its span as an outing row writes it (2 to 4 December), so a tour running today, on top of the list,
 * reads as running. The year only when the date leaves this one.
 */
export function tourDateLabel(
  tour: Pick<Tour, 'plannedDate' | 'endDate'>,
  formatDate: Format,
  formatDateRange: FormatRange,
  today = new Date(),
): string | null {
  const start = tour.plannedDate;
  if (!start) return null;
  const end = tour.endDate && tour.endDate > start ? tour.endDate : null;
  const thisYear = today.getFullYear();
  const otherYear =
    start.getFullYear() !== thisYear || (end?.getFullYear() ?? thisYear) !== thisYear;
  const year = otherYear ? { year: 'numeric' as const } : {};
  return end
    ? formatDateRange(start, end, { day: 'numeric', month: 'short', ...year })
    : formatDate(start, { weekday: 'short', day: 'numeric', month: 'short', ...year });
}
