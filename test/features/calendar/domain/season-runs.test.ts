import { seasonOrder, seasonRuns, seasonSlot } from '@/features/calendar/domain/season-runs';
import type { Season } from '@/features/tours/data/models/season';

// Axis order: [winter=0, spring=1, summer=2, autumn=3]
describe('seasonRuns', () => {
  it('merges adjacent seasons into one spanning run', () => {
    expect(seasonRuns(['spring', 'summer'])).toEqual([{ start: 1, span: 2 }]);
  });

  it('spans the full axis for all four contiguous seasons', () => {
    expect(seasonRuns(['winter', 'spring', 'summer', 'autumn'])).toEqual([{ start: 0, span: 4 }]);
  });

  it('keeps non-contiguous seasons as separate runs, never bridging the gap', () => {
    expect(seasonRuns(['winter', 'summer'])).toEqual([
      { start: 0, span: 1 },
      { start: 2, span: 1 },
    ]);
  });

  it('does NOT wrap around: autumn + winter are two separate runs', () => {
    expect(seasonRuns(['autumn', 'winter'])).toEqual([
      { start: 0, span: 1 },
      { start: 3, span: 1 },
    ]);
  });

  it('ignores input order and duplicates', () => {
    expect(seasonRuns(['summer', 'spring', 'summer'])).toEqual([{ start: 1, span: 2 }]);
  });

  it('returns no runs for an empty array or null', () => {
    expect(seasonRuns([])).toEqual([]);
    expect(seasonRuns(null)).toEqual([]);
  });
});

describe('seasonOrder', () => {
  const t = (name: string | null, seasons: Season[] | null) => ({ name, seasons });
  const names = (tours: { name: string | null }[]) => tours.map((x) => x.name);
  const year = [t('W', ['winter']), t('Sp', ['spring']), t('Su', ['summer']), t('A', ['autumn'])];

  it.each([
    [0, ['W', 'Sp', 'Su', 'A']],
    [1, ['Sp', 'Su', 'A', 'W']],
    [2, ['Su', 'A', 'W', 'Sp']],
    [3, ['A', 'W', 'Sp', 'Su']],
  ])('should start at the current season %i and wrap round the year', (current, expected) => {
    expect(names(seasonOrder(year, current))).toEqual(expected);
  });

  it('should sort a tour on several seasons by the nearest one', () => {
    // December: autumn + winter counts as winter, before a spring tour.
    expect(names(seasonOrder([t('Sp', ['spring']), t('AW', ['autumn', 'winter'])], 0))).toEqual([
      'AW',
      'Sp',
    ]);
  });

  it('should list tours without seasons last, null and empty alike', () => {
    expect(names(seasonOrder([t('none', null), t('empty', []), t('A', ['autumn'])], 0))).toEqual([
      'A',
      'empty',
      'none',
    ]);
  });

  it('should break ties by name, accents and numbers read as people do, unnamed last', () => {
    const tours = [
      t(null, ['winter']),
      t('Tour 10', ['winter']),
      t('Balmhorn', ['winter']),
      t('Äbeni Flue', ['winter']),
      t('Tour 2', ['winter']),
      t('Abendberg', ['winter']),
    ];
    expect(names(seasonOrder(tours, 0))).toEqual([
      'Abendberg',
      'Äbeni Flue',
      'Balmhorn',
      'Tour 2',
      'Tour 10',
      null,
    ]);
  });

  it('should leave its input untouched', () => {
    const input = [t('Su', ['summer']), t('W', ['winter'])];
    seasonOrder(input, 0);
    expect(names(input)).toEqual(['Su', 'W']);
  });
});

describe('seasonSlot', () => {
  it.each([
    [11, 0],
    [0, 0],
    [1, 0],
    [2, 1],
    [5, 2],
    [8, 3],
    [10, 3],
  ])('should put month %i in slot %i', (month, slot) => {
    expect(seasonSlot(month)).toBe(slot);
  });
});
