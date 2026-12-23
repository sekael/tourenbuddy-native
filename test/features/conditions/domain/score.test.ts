import {
  dayScore,
  nearness,
  nearnessUnder,
  weightsOf,
  WEIGHTS,
  WEIGHT_KEYS,
} from '@/features/conditions/domain/score';

const L = (caution: number | null, bad: number | null) => ({ caution, bad });

describe('nearness (owner, 2026-12-19, O-21)', () => {
  it.each([
    [10, 0],
    [20, 0],
    [30, 0.5],
    [40, 1],
    [50, 1.5],
    [60, 2],
    [90, 2],
  ])('should count %i km/h gusts against 40 / 60 as %d, from half the mixed value', (v, n) => {
    expect(nearness(v, L(40, 60))).toBeCloseTo(n);
  });

  it('should rise to 2 at a poor end alone, stop at 1 at a mixed end alone, and be 0 for never', () => {
    expect(nearness(0.5, L(null, 1))).toBe(0);
    expect(nearness(0.75, L(null, 1))).toBeCloseTo(1);
    expect(nearness(1, L(null, 1))).toBe(2);
    expect(nearness(45, L(30, null))).toBe(1);
    expect(nearness(500, L(null, null))).toBe(0);
  });

  it('should count a temperature from 5 °C under its limit, not from half of it', () => {
    expect(nearness(20, L(25, 30), 'temperature')).toBe(0);
    expect(nearness(22.5, L(25, 30), 'temperature')).toBeCloseTo(0.5);
    expect(nearness(12, L(25, 30))).toBe(0);
  });

  it('should count a ski base from one and a half times its mixed depth down', () => {
    expect(nearnessUnder(45, L(30, 10))).toBe(0);
    expect(nearnessUnder(37.5, L(30, 10))).toBeCloseTo(0.5);
    expect(nearnessUnder(30, L(30, 10))).toBe(1);
    expect(nearnessUnder(20, L(30, 10))).toBeCloseTo(1.5);
    expect(nearnessUnder(4, L(30, 10))).toBe(2);
  });
});

describe('dayScore', () => {
  it('should give each activity weights summing to 100', () => {
    for (const weights of Object.values(WEIGHTS))
      expect(WEIGHT_KEYS.reduce((sum, key) => sum + (weights[key] ?? 0), 0)).toBe(100);
  });

  it('should score the help page’s examples as it says (O-21)', () => {
    // Good: ski gusts of 30 of 40 km/h are half the gusts' weight of 15, 7.5 of 100 points.
    expect(dayScore('good', { wind: 0.5 }, ['skitour'])).toBe(98);
    expect(dayScore('good', {}, ['skitour'])).toBe(100);
    // Mixed: 6 mm on a ride, mixed from 2, poor from 10: 1.5 × 15, 22.5 of 200 points.
    expect(nearness(6, L(2, 10))).toBeCloseTo(1.5);
    expect(dayScore('mixed', { precipitation: 1.5 }, ['mountain-biking'])).toBe(62);
  });

  it('should keep the score in its verdict’s range, whatever the factors', () => {
    const all = (n: number) => Object.fromEntries(WEIGHT_KEYS.map((key) => [key, n]));
    expect(dayScore('good', all(0.99), ['skitour'])).toBe(67);
    expect(dayScore('mixed', {}, ['skitour'])).toBe(66);
    expect(dayScore('mixed', all(1.99), ['skitour'])).toBe(34);
    expect(dayScore('poor', {}, ['hiking'])).toBe(33);
    expect(dayScore('poor', all(2), ['hiking'])).toBe(0);
  });

  it('should still order flights within a colour, their gusts weighing 65 (round 11)', () => {
    // F-G14-score-zero-flat: every mixed or poor flight read the same.
    const gusty = dayScore('mixed', { wind: 1.1 }, ['paragliding']);
    const stormy = dayScore('mixed', { wind: 1.9 }, ['paragliding']);
    expect(gusty).toBeGreaterThan(stormy);
    expect(stormy).toBeGreaterThan(34);
    expect(dayScore('poor', { wind: 2 }, ['paragliding'])).toBeGreaterThan(
      dayScore('poor', { wind: 2, precipitation: 2, sky: 2 }, ['paragliding']),
    );
  });

  it('should weigh a tour of several activities by the highest weight of each, out of 100', () => {
    const weights = weightsOf(['hiking', 'paragliding']);
    expect(Object.values(weights).reduce((a, b) => a + (b ?? 0), 0)).toBeCloseTo(100);
    expect(weights.wind).toBeGreaterThan(weights.snowCover!);
    expect(weightsOf([])).toEqual(weightsOf(['hiking']));
  });
});
