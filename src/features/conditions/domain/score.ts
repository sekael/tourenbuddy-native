import type { TourType } from '@/features/tours/data/models/tour-type';

import type { Verdict } from './conditions';
import type { Limit } from './limits';

/**
 * A day's score out of 100 (owner, 2026-12-19, O-21; the expert panel's hybrid,
 * `docs/recommendation-engine.md`, "The score"). The verdict stays the worst factor and picks the
 * score's colour and range; within it, the score falls the nearer the day's factors come to the
 * user's limits, each by its weight for the activity. It orders the recommendations.
 */

/** The factors that weigh in a score. */
export const WEIGHT_KEYS = [
  'avalanche',
  'wind',
  'precipitation',
  'snowCover',
  'newSnow',
  'warmth',
  'wetBefore',
  'sky',
  'ice',
  'freezingAbove',
] as const;
export type WeightKey = (typeof WEIGHT_KEYS)[number];
export type Weights = Partial<Record<WeightKey, number>>;

const SKI: Weights = {
  avalanche: 30,
  snowCover: 15,
  wind: 15,
  newSnow: 15,
  warmth: 10,
  precipitation: 10,
  sky: 5,
};

/** Per activity, summing to 100: the panel's answers (`.review/scoring`, 2026-12-19). */
export const WEIGHTS: Record<TourType, Weights> = {
  skiing: SKI,
  snowboarding: SKI,
  skitour: SKI,
  splitboarding: SKI,
  'ski-mountaineering': SKI,
  hiking: {
    sky: 25,
    snowCover: 20,
    precipitation: 15,
    wind: 10,
    avalanche: 10,
    newSnow: 8,
    warmth: 7,
    ice: 5,
  },
  trailrunning: {
    snowCover: 25,
    wind: 20,
    precipitation: 15,
    warmth: 15,
    newSnow: 10,
    avalanche: 10,
    ice: 5,
  },
  'mountain-biking': {
    wetBefore: 25,
    snowCover: 20,
    precipitation: 15,
    newSnow: 10,
    wind: 10,
    warmth: 10,
    ice: 5,
    avalanche: 5,
  },
  climbing: {
    newSnow: 20,
    wind: 20,
    precipitation: 15,
    freezingAbove: 15,
    sky: 10,
    avalanche: 5,
    snowCover: 5,
    warmth: 5,
    ice: 5,
  },
  mountaineering: {
    avalanche: 30,
    newSnow: 20,
    wind: 15,
    freezingAbove: 15,
    precipitation: 10,
    sky: 10,
  },
  paragliding: { wind: 65, precipitation: 20, sky: 15 },
};

/**
 * How near a value comes to its limit: 0 up to half the mixed value (a temperature: up to 5 °C
 * under it), rising to 1 at mixed and 2 at poor, 2 beyond. Not a share of the limit: 30 of 40 km/h
 * gusts is 0.5, 20 nothing (the panel: a breeze is no part of a problem).
 */
export function nearness(
  value: number,
  { caution, bad }: Limit,
  scale: 'amount' | 'temperature' = 'amount',
): number {
  const first = caution ?? bad;
  if (first == null) return 0;
  const from = scale === 'amount' ? first / 2 : first - 5;
  if (value <= from) return 0;
  // Only a poor end: the way up to it counts double.
  const top = caution == null ? 2 : 1;
  if (value < first) return (top * (value - from)) / (first - from);
  if (bad == null) return 1;
  if (caution == null || value >= bad) return 2;
  return 1 + (value - caution) / (bad - caution);
}

/** A ski base against its "under" limit: 0 from one and a half times the mixed depth, 2 under poor. */
export function nearnessUnder(depth: number, { caution, bad }: Limit): number {
  const first = caution ?? bad;
  if (first == null) return 0;
  const from = first * 1.5;
  if (depth >= from) return 0;
  const top = caution == null ? 2 : 1;
  if (depth > first) return (top * (from - depth)) / (from - first);
  if (bad == null) return 1;
  if (caution == null || depth <= bad) return 2;
  return 1 + (caution - depth) / (caution - bad);
}

/** Each verdict's range, so the score's colour is the dot's: good 67–100, mixed 34–66, poor 0–33. */
export const SCORE_BANDS: Record<Verdict, readonly [number, number]> = {
  good: [67, 100],
  mixed: [34, 66],
  poor: [0, 33],
};

/**
 * The points (weight × nearness) that take a day to the bottom of its range: a good day's factors
 * all at their mixed limit (100), a mixed or poor day's all at their poor limit (200). So no single
 * heavy factor (a flight's gusts weigh 65) pins every day to the bottom (round 11, F-G14-score-zero-flat).
 */
export const SCORE_SPAN: Record<Verdict, number> = { good: 100, mixed: 200, poor: 200 };

/** A tour's weights: per factor the highest among its activities (an untyped tour: a hike), out of 100. */
export function weightsOf(types: readonly TourType[]): Weights {
  const own = types.length ? types : (['hiking'] as const);
  const raw = WEIGHT_KEYS.map((key) => [key, Math.max(0, ...own.map((t) => WEIGHTS[t][key] ?? 0))]);
  const total = raw.reduce((sum, [, w]) => sum + (w as number), 0);
  return Object.fromEntries(
    raw.filter(([, w]) => w).map(([key, w]) => [key, ((w as number) * 100) / total]),
  );
}

/**
 * The score: from the top of the verdict's range, less the points the factors cost (each its weight
 * × its nearness), in proportion to `SCORE_SPAN`.
 */
export function dayScore(
  verdict: Verdict,
  near: Partial<Record<WeightKey, number>>,
  types: readonly TourType[],
): number {
  const weights = weightsOf(types);
  const points = WEIGHT_KEYS.reduce(
    (sum, key) => sum + (weights[key] ?? 0) * Math.min(2, near[key] ?? 0),
    0,
  );
  const [low, high] = SCORE_BANDS[verdict];
  return Math.round(high - (high - low) * Math.min(1, points / SCORE_SPAN[verdict]));
}
