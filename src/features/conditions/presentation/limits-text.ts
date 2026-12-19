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
  switch (key) {
    case 'gusts':
      return { unit: 'kmh', step: 5, min: 5, max: 150, ends: BOTH };
    case 'precipitation':
    case 'snowfall':
      return { unit: 'mm', step: 1, min: 1, max: 50, ends: BOTH };
    case 'snowCover':
      return skis
        ? { unit: 'cm', step: 5, min: 5, max: 200, ends: BOTH }
        : { unit: 'cm', step: 1, min: 1, max: 50, ends: BOTH };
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
  if (key === 'precipitation' && SKI_TYPES.includes(type))
    return t('conditions.limits.factor.rainSki');
  return t(`conditions.limits.factor.${key}` as 'conditions.limits.factor.gusts');
}

/**
 * Typing a limit (O-13): a whole number, clamped to the range; empty, or 0 for a ski base, is never.
 * `undefined` when it isn't a number: nothing changes.
 */
export function parseLimit(
  spec: LimitSpec,
  under: boolean,
  text: string,
): number | null | undefined {
  const trimmed = text.trim().replace(',', '.').replace('−', '-');
  if (trimmed === '') return null;
  if (!/^-?\d+(\.\d*)?$/.test(trimmed)) return undefined;
  const value = Math.round(Number(trimmed));
  if (under && value <= 0) return null;
  return Math.min(spec.max, Math.max(spec.min, value));
}

/** What to type: "Mixed from, now 40 km/h. Between 5 and 150 km/h." */
export const entryHint = (
  t: TFunction,
  fmt: Fmt,
  spec: LimitSpec,
  end: string,
  value: number | null,
) =>
  t('conditions.limits.entry', {
    end,
    now: limitValue(t, fmt, spec, value),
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
  const changed = spec.ends.some((end) => current[end] !== def[end]);
  const defaults = changed
    ? t('conditions.limits.defaults', {
        values: spec.ends
          .map((end) => `${endLabel(t, type, key, end)} ${limitValue(t, fmt, spec, def[end])}`)
          .join(', '),
      })
    : null;
  return [hint, defaults].filter(Boolean).join('\n');
}
