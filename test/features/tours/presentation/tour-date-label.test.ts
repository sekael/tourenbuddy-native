import { tourDateLabel } from '@/features/tours/presentation/tour-date-label';

// The formatters as both platforms build them, in English.
const formatDate = (date: Date, options?: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en', options).format(date);
const formatDateRange = (start: Date, end: Date, options?: Intl.DateTimeFormatOptions) => {
  const fmt = new Intl.DateTimeFormat('en', options);
  return start.getTime() === end.getTime() ? fmt.format(start) : fmt.formatRange(start, end);
};
const today = new Date(2026, 11, 3);
const label = (plannedDate: Date | null, endDate: Date | null = null) =>
  tourDateLabel({ plannedDate, endDate }, formatDate, formatDateRange, today);

describe('tourDateLabel', () => {
  it('should give a multi-day tour its span, without weekdays', () => {
    expect(label(new Date(2026, 11, 2), new Date(2026, 11, 4))).not.toMatch(/Wed|Fri/);
    expect(label(new Date(2026, 11, 2), new Date(2026, 11, 4))).toBe(
      formatDateRange(new Date(2026, 11, 2), new Date(2026, 11, 4), {
        day: 'numeric',
        month: 'short',
      }),
    );
  });

  it('should give one day with its weekday, an end on the same day too', () => {
    const day = new Date(2026, 11, 9);
    const single = formatDate(day, { weekday: 'short', day: 'numeric', month: 'short' });
    expect(label(day)).toBe(single);
    expect(label(day, new Date(2026, 11, 9))).toBe(single);
  });

  it('should add the year when the span reaches into another year', () => {
    expect(label(new Date(2026, 11, 30), new Date(2027, 0, 2))).toMatch(/2027/);
    expect(label(new Date(2027, 0, 2))).toMatch(/2027/);
    expect(label(new Date(2026, 11, 9))).not.toMatch(/2026/);
  });

  it('should give no label without a date', () => {
    expect(label(null)).toBeNull();
  });
});
