import type { TourType } from '@/features/tours/data/models/tour-type';

/**
 * The thresholds the rule engine judges by, per activity (#88, owner 2026-12-18: an expert setting
 * with the panel's values as defaults; docs/recommendations.md, "Rules"). A user's own values
 * replace a default factor by factor; whatever they never changed follows the defaults, so better
 * defaults later reach them too.
 */

/**
 * From `caution` a day is mixed, from `bad` poor; for a ski base (`snowCover` on skis) under them.
 * Null: never.
 */
export type Limit = { caution: number | null; bad: number | null };

export const LIMIT_KEYS = [
  'gusts',
  'precipitation',
  'snowfall',
  'snowCover',
  'newSnow',
  'snowWind',
  'thaw',
  'heat',
  'rainDayBefore',
  'rainThreeDays',
  'avalanche',
] as const;

/**
 * - `gusts`: km/h at the goal (a flight or ride: its worst place). `precipitation`: mm likewise; on
 *   skis the rain in it alone (O-4).
 * - `snowfall`: skis, mm of the day's precipitation that falls as snow (O-12).
 * - `snowCover`: cm on the ground; skis want at least, boots, tyres and hands at most.
 * - `newSnow`: cm the day before and the day.
 * - `snowWind`: skis, the gusts (km/h) that make snowfall poor (O-4).
 * - `thaw`: skis, °C at the warmest snow place. `heat`: °C at the warmest of start, goal and end.
 * - `rainDayBefore`, `rainThreeDays`: bikes, mm before the day.
 * - `avalanche`: the SLF danger level, where the bulletin concerns the tour (on the snowpack).
 */
export type LimitKey = (typeof LIMIT_KEYS)[number];

export type Limits = Partial<Record<LimitKey, Limit>>;

/** A user's own values: per activity, the factors they changed. */
export type LimitOverrides = Partial<Record<TourType, Limits>>;

const L = (caution: number | null, bad: number | null): Limit => ({ caution, bad });

const SKI: Limits = {
  gusts: L(40, 60),
  // Rain: wet snow and skins, chilled through.
  precipitation: L(2, 10),
  // Snowfall stays good up to 10 mm (about 7 cm), then is not optimal, never unsuited by itself
  // (owner, 2026-12-18, O-4 and O-12).
  snowfall: L(10, null),
  snowCover: L(30, 10),
  // Snowfall is not optimal, never unsuited by itself (owner, 2026-12-18, O-4).
  newSnow: L(30, null),
  snowWind: L(null, 40),
  thaw: L(5, null),
  // Every sport on the snowpack, pistes and bike trails too (owner, 2026-12-19, O-20).
  avalanche: L(3, 4),
};
const ON_FOOT = {
  precipitation: L(2, 10),
  newSnow: L(2, 10),
  heat: L(25, 30),
  avalanche: L(3, 4),
};

/** The defaults (expert panel and owner, 2026-12-17 and 18): the keys an activity is judged by. */
export const DEFAULT_LIMITS: Record<TourType, Limits> = {
  skiing: SKI,
  snowboarding: SKI,
  skitour: SKI,
  splitboarding: SKI,
  'ski-mountaineering': SKI,
  hiking: { ...ON_FOOT, gusts: L(50, 70), snowCover: L(5, 20) },
  trailrunning: { ...ON_FOOT, gusts: L(40, 60), snowCover: L(5, 10) },
  'mountain-biking': {
    gusts: L(50, 70),
    precipitation: L(2, 10),
    snowCover: L(3, 10),
    newSnow: L(2, 10),
    heat: L(25, 30),
    rainDayBefore: L(10, 30),
    rainThreeDays: L(40, 80),
    avalanche: L(3, 4),
  },
  // Rock wants no new snow at all.
  climbing: { ...ON_FOOT, gusts: L(40, 60), snowCover: L(5, 20), newSnow: L(null, 1) },
  mountaineering: {
    gusts: L(40, 60),
    precipitation: L(2, 10),
    newSnow: L(10, 30),
    avalanche: L(3, 4),
  },
  // Any rain or snowfall grounds a flight: mixed from a shower's 0.5 mm, poor from 2 mm (paragliding
  // coach, round 17, F-G14-precip-too-lenient).
  paragliding: { gusts: L(15, 25), precipitation: L(0.5, 2) },
};

/** Activities whose snow rule asks for a base: the limit lies under the value. */
export const SKI_TYPES: readonly TourType[] = [
  'skiing',
  'snowboarding',
  'skitour',
  'splitboarding',
  'ski-mountaineering',
];

/** Whether a limit reads "under" (a ski base) rather than "from". */
export const isUnder = (type: TourType, key: LimitKey) =>
  key === 'snowCover' && SKI_TYPES.includes(type);

/** An activity's limits: the user's where set, else the defaults; only the keys it is judged by. */
export function limitsOf(type: TourType, overrides: LimitOverrides | null | undefined): Limits {
  const own = overrides?.[type];
  if (!own) return DEFAULT_LIMITS[type];
  const out: Limits = {};
  for (const key of LIMIT_KEYS) {
    const value = DEFAULT_LIMITS[type][key];
    if (value) out[key] = own[key] ?? value;
  }
  return out;
}

const NEVER = (n: number | null) => n ?? Infinity;

/**
 * The strictest limit of a factor among some activities (a tour of several; an untyped one is a
 * hike): the lowest "from" value, the highest "under" value; null where all say never.
 */
export function strictest(
  types: readonly TourType[],
  key: LimitKey,
  overrides: LimitOverrides | null | undefined,
): Limit {
  const own = types.length ? types : (['hiking'] as const);
  const limits = own.map((type) => limitsOf(type, overrides)[key]).filter((l) => !!l);
  if (limits.length === 0) return L(null, null);
  const under = own.some((type) => isUnder(type, key));
  const pick = (end: 'caution' | 'bad') => {
    const values = limits.map((l) => l[end]);
    if (under) {
      const set = values.filter((v): v is number => v != null);
      return set.length ? Math.max(...set) : null;
    }
    const min = Math.min(...values.map(NEVER));
    return Number.isFinite(min) ? min : null;
  };
  return { caution: pick('caution'), bad: pick('bad') };
}

/** `overrides` with one activity's factor set; a value equal to the default is dropped. */
export function withLimit(
  overrides: LimitOverrides | null | undefined,
  type: TourType,
  key: LimitKey,
  limit: Limit,
): LimitOverrides {
  const next: LimitOverrides = { ...overrides };
  const own: Limits = { ...next[type] };
  const value = DEFAULT_LIMITS[type][key];
  if (value && value.caution === limit.caution && value.bad === limit.bad) delete own[key];
  else own[key] = limit;
  if (Object.keys(own).length) next[type] = own;
  else delete next[type];
  return next;
}

/** `overrides` without an activity's own values (back to the defaults). */
export function withoutActivity(
  overrides: LimitOverrides | null | undefined,
  type: TourType,
): LimitOverrides {
  const next: LimitOverrides = { ...overrides };
  delete next[type];
  return next;
}

/** Whether a user changed anything for an activity (that the activity is judged by). */
export const isCustom = (type: TourType, overrides: LimitOverrides | null | undefined) =>
  LIMIT_KEYS.some((key) => DEFAULT_LIMITS[type][key] && overrides?.[type]?.[key]);

/**
 * A limit with one end set, the other moved along where it would cross (mixed never comes after
 * poor). An end at never stays where it is: "never mixed, poor from 1 cm" is a rule of its own.
 */
export function withEnd(
  limit: Limit,
  end: 'caution' | 'bad',
  value: number | null,
  under: boolean,
): Limit {
  const next = { ...limit, [end]: value };
  const other = end === 'caution' ? 'bad' : 'caution';
  if (value == null || next[other] == null) return next;
  // From-limits climb: caution ≤ bad; under-limits fall: caution ≥ bad.
  const crossed = (end === 'caution') === !under ? value > next[other]! : value < next[other]!;
  return crossed ? { ...next, [other]: value } : next;
}
