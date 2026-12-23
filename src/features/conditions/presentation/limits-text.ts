import type { TFunction } from 'i18next';

import type { Formatter } from '@/core/i18n/format';
import type { TourType } from '@/features/tours/data/models/tour-type';

import {
  DEFAULT_LIMITS,
  isUnder,
  LIMIT_KEYS,
  SKI_TYPES,
  type Limit,
  type LimitKey,
} from '../domain/limits';

type Fmt = Pick<Formatter, 'formatNumber'>;
export type End = 'caution' | 'bad';

/** How a limit is set: its unit, the step and range, and which ends a user sets. */
export type LimitSpec = {
  unit: 'kmh' | 'mm' | 'cm' | 'celsius' | 'level';
  step: number;
  min: number;
  max: number;
  ends: readonly End[];
};

const BOTH: readonly End[] = ['caution', 'bad'];

/** The steps and ranges of the settings (O-5): wide enough for experts, in the units of the rules. */
export function specOf(type: TourType, key: LimitKey): LimitSpec {
  const skis = SKI_TYPES.includes(type);
  // A pilot sets gusts to the km/h and drizzle to the half millimetre (round 17,
  // F-G19-limits-slider-range).
  const flying = type === 'paragliding';
  switch (key) {
    case 'gusts':
      return flying
        ? { unit: 'kmh', step: 1, min: 5, max: 60, ends: BOTH }
        : { unit: 'kmh', step: 5, min: 5, max: 150, ends: BOTH };
    case 'precipitation':
      return flying
        ? { unit: 'mm', step: 0.5, min: 0.5, max: 20, ends: BOTH }
        : { unit: 'mm', step: 1, min: 1, max: 50, ends: BOTH };
    // A big dump brings 60–100 mm of water (a freerider's poor day).
    case 'snowfall':
      return { unit: 'mm', step: 1, min: 1, max: 100, ends: BOTH };
    case 'snowCover':
      return skis
        ? { unit: 'cm', step: 5, min: 5, max: 200, ends: BOTH }
        : { unit: 'cm', step: 1, min: 1, max: 100, ends: BOTH };
    case 'newSnow':
      return skis
        ? { unit: 'cm', step: 5, min: 5, max: 150, ends: BOTH }
        : { unit: 'cm', step: 1, min: 1, max: 50, ends: BOTH };
    case 'snowWind':
      return { unit: 'kmh', step: 5, min: 5, max: 150, ends: ['bad'] };
    case 'thaw':
      return { unit: 'celsius', step: 1, min: -5, max: 20, ends: ['caution'] };
    case 'heat':
      return { unit: 'celsius', step: 1, min: 15, max: 45, ends: BOTH };
    case 'rainDayBefore':
      return { unit: 'mm', step: 5, min: 5, max: 100, ends: BOTH };
    case 'rainThreeDays':
      return { unit: 'mm', step: 10, min: 10, max: 200, ends: BOTH };
    case 'avalanche':
      return { unit: 'level', step: 1, min: 1, max: 5, ends: BOTH };
  }
}

/** The factors an activity is judged by, in the rules' order. */
export const limitKeysOf = (type: TourType) =>
  LIMIT_KEYS.filter((key) => DEFAULT_LIMITS[type][key]);

/**
 * A limit end as a stepper counts it: never sits one step past the range ("from" limits), or at 0
 * for a ski base (under 0 cm never happens).
 */
export function toStep(spec: LimitSpec, under: boolean, value: number | null): number {
  if (value != null) return value;
  return under ? 0 : spec.max + spec.step;
}

export function fromStep(spec: LimitSpec, under: boolean, step: number): number | null {
  if (under) return step <= 0 ? null : step;
  return step > spec.max ? null : step;
}

/** The stepper's range, never included. */
export const stepRange = (spec: LimitSpec, under: boolean) =>
  under ? { min: 0, max: spec.max } : { min: spec.min, max: spec.max + spec.step };

/** "40 km/h", "3 – considerable", "never". */
export function limitValue(t: TFunction, fmt: Fmt, spec: LimitSpec, value: number | null): string {
  if (value == null) return t('conditions.limits.never');
  if (spec.unit === 'level')
    return t('conditions.limits.unit.level', {
      value,
      label: t(`conditions.avalanche.levelTitle.${value}` as 'conditions.avalanche.levelTitle.1'),
    });
  return t(`conditions.limits.unit.${spec.unit}` as 'conditions.limits.unit.kmh', {
    value: fmt.formatNumber(value),
  });
}

/** "Mixed from", "Poor under". */
export const endLabel = (t: TFunction, type: TourType, key: LimitKey, end: End) =>
  t(`conditions.limits.${end}${isUnder(type, key) ? 'Under' : ''}` as 'conditions.limits.caution');

/** The factor's heading: on skis a base and rain read differently from snow and wet on a trail. */
export function factorTitle(t: TFunction, type: TourType, key: LimitKey): string {
  if (key === 'snowCover' && isUnder(type, key)) return t('conditions.limits.factor.snowBase');
  // A flight or a ride is judged at each of its places (O-19).
  if (key === 'gusts' && (type === 'paragliding' || type === 'mountain-biking'))
    return t('conditions.limits.factor.gustsEverywhere');
  if (key === 'precipitation' && SKI_TYPES.includes(type))
    return t('conditions.limits.factor.rainSki');
  return t(`conditions.limits.factor.${key}` as 'conditions.limits.factor.gusts');
}

/**
 * Whether a typed 0 means never: wherever 0 lies outside the range (all but the thaw's degrees), as
 * a ski base's 0 always did. The owner could not set never where a value had to be at least 5
 * (2026-12-21).
 */
export const zeroIsNever = (spec: LimitSpec, under: boolean) => under || spec.min > 0;

/**
 * Typing a limit (O-13): a number as typed, to a tenth (7.5 °C stays 7.5: rounded to 8 unseen, round
 * 1 of the follow-up); empty, the word for never, or 0 where it lies outside the range, never.
 * `undefined` when it isn't a number or lies outside the range: nothing changes, and the app says the
 * range (round 17, F-G10-limit-invalid-entry: "-5" became 1 unseen).
 */
export function parseLimit(
  spec: LimitSpec,
  under: boolean,
  text: string,
  never?: string,
): number | null | undefined {
  const trimmed = text.trim().replace(',', '.').replace('−', '-');
  if (trimmed === '' || (never && trimmed.toLowerCase() === never.toLowerCase())) return null;
  if (!/^-?\d+(\.\d*)?$/.test(trimmed)) return undefined;
  if (Number(trimmed) === 0 && zeroIsNever(spec, under)) return null;
  const value = Math.round(Number(trimmed) * 10) / 10;
  if (under && value <= 0) return null;
  return value < spec.min || value > spec.max ? undefined : value;
}

/** What to type: "Mixed from, now 40 km/h. Between 5 and 150 km/h, 0 for never." */
export const entryHint = (
  t: TFunction,
  fmt: Fmt,
  spec: LimitSpec,
  under: boolean,
  end: string,
  value: number | null,
) =>
  t(zeroIsNever(spec, under) ? 'conditions.limits.entryNever' : 'conditions.limits.entry', {
    end,
    now: limitValue(t, fmt, spec, value),
    min: fmt.formatNumber(spec.min),
    max: limitValue(t, fmt, spec, spec.max),
  });

/**
 * After a rejected entry, a plain sentence: "Not saved: enter 5 to 60 km/h." (round 18,
 * F-G10-limit-hint-wording: the entry hint read like a label there).
 */
export const rejectedHint = (t: TFunction, fmt: Fmt, spec: LimitSpec, under: boolean) =>
  t(zeroIsNever(spec, under) ? 'conditions.limits.rejectedNever' : 'conditions.limits.rejected', {
    min: fmt.formatNumber(spec.min),
    max: limitValue(t, fmt, spec, spec.max),
  });

/** Under a factor: what it means where it needs saying, and the default to go back to. */
export function factorFooter(
  t: TFunction,
  fmt: Fmt,
  type: TourType,
  key: LimitKey,
  current: Limit,
): string {
  const spec = specOf(type, key);
  const def = DEFAULT_LIMITS[type][key]!;
  const skis = SKI_TYPES.includes(type);
  const hint =
    skis && key === 'newSnow'
      ? t('conditions.limits.hint.newSnowSki')
      : skis && key === 'precipitation'
        ? null
        : t(`conditions.limits.hint.${key}` as 'conditions.limits.hint.gusts', {
            defaultValue: '',
          });
  // Mixed never comes after poor: an end set past the other takes it along, which the footer says
  // (round 1 of the follow-up, F-G1-poor-mixed-clamp-silent).
  const together =
    spec.ends.length === 2 && current.caution != null && current.caution === current.bad
      ? t(isUnder(type, key) ? 'conditions.limits.togetherUnder' : 'conditions.limits.together', {
          value: limitValue(t, fmt, spec, current.bad),
        })
      : null;
  const changed = spec.ends.some((end) => current[end] !== def[end]);
  const defaults = changed
    ? t('conditions.limits.defaults', {
        values: spec.ends
          .map((end) => `${endLabel(t, type, key, end)} ${limitValue(t, fmt, spec, def[end])}`)
          .join(', '),
      })
    : null;
  return [hint, together, defaults].filter(Boolean).join('\n');
}
