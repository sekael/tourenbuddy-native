import type { TFunction } from 'i18next';

import {
  TOUR_TYPE_I18N_KEYS,
  TOUR_TYPE_VALUES,
  type TourType,
} from '@/features/tours/data/models/tour-type';

import type { Verdict } from '../domain/conditions';
import { SCORE_BANDS, WEIGHTS, type WeightKey } from '../domain/score';

/** Activities with the same weights, and their weights in words, heaviest first. */
export type WeightGroup = { types: TourType[]; activities: string; weights: string };

/**
 * Profile → "How recommendations work" (owner, 2026-12-19, O-21), its words for the native page and
 * the web's: the colour from the worst factor, the score within it, the weights per activity.
 */
export function scoringHelp(t: TFunction) {
  const groups: WeightGroup[] = [];
  for (const type of TOUR_TYPE_VALUES) {
    const group = groups.find((g) => WEIGHTS[g.types[0]!] === WEIGHTS[type]);
    if (group) group.types.push(type);
    else groups.push({ types: [type], activities: '', weights: '' });
  }
  for (const group of groups) {
    group.activities = group.types
      .map((type) => t(`tours.type.${TOUR_TYPE_I18N_KEYS[type]}` as 'tours.type.hiking'))
      .join(', ');
    group.weights = (Object.entries(WEIGHTS[group.types[0]!]) as [WeightKey, number][])
      .sort(([, a], [, b]) => b - a)
      .map(([key, weight]) =>
        t('conditions.score.help.weight', {
          factor: t(`conditions.score.help.factor.${key}` as 'conditions.score.help.factor.wind'),
          weight,
        }),
      )
      .join(' · ');
  }
  const bands = (['good', 'mixed', 'poor'] as const).map((verdict: Verdict) => ({
    verdict,
    title: t(`conditions.verdictShort.${verdict}`),
    range: t('conditions.score.help.range', {
      low: SCORE_BANDS[verdict][0],
      high: SCORE_BANDS[verdict][1],
    }),
  }));
  return { bands, groups };
}
