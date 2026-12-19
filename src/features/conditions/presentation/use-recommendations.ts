import { useMemo } from 'react';

import type { Tour } from '@/features/tours/domain/entities/tour';

import { statusDay, verdictRank, type TourConditions, type Verdict } from '../domain/conditions';
import { areaOf, useTourConditions, type ConditionsView } from './stores/conditions-store';

type Entry = { tour: Tour; conditions: TourConditions; area: string | null };

/**
 * The user's open tours (`tours`: as the list shows them, its filters applied) with their
 * conditions and areas: what the overview and the day view read.
 */
export function useRecommendations(listed: readonly Tour[]): {
  tours: Tour[];
  entries: Entry[];
  view: ConditionsView;
  /** The forecast's days (today first) with the best verdict anywhere that day. */
  days: { day: string; verdict: Verdict }[];
} {
  const tours = useMemo(() => listed.filter((tour) => !tour.completed), [listed]);
  const view = useTourConditions(tours);
  const entries = useMemo(
    () =>
      tours.map((tour) => ({
        tour,
        conditions: view.conditions.get(tour.id) ?? ({ kind: 'pending' } as const),
        area: areaOf(tour),
      })),
    [tours, view.conditions],
  );
  const days = useMemo(() => {
    const best = new Map<string, Verdict>();
    for (const { conditions } of entries) {
      if (conditions.kind !== 'ready') continue;
      for (const d of conditions.days) {
        const current = best.get(d.day);
        if (!current || verdictRank(d.verdict) < verdictRank(current)) best.set(d.day, d.verdict);
      }
    }
    return [...best]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, verdict]) => ({ day, verdict }));
  }, [entries]);
  return { tours, entries, view, days };
}

/**
 * Every open tour's status for My Tours (owner, 2026-12-18): its verdict on its planned day in the
 * forecast, else today. Tours without one yet (loading, done) have none.
 */
export function useTourStatuses(listed: readonly Tour[]): Map<string, Verdict> {
  const tours = useMemo(() => listed.filter((tour) => !tour.completed), [listed]);
  const view = useTourConditions(tours);
  return useMemo(() => {
    const statuses = new Map<string, Verdict>();
    for (const [id, conditions] of view.conditions) {
      const day = statusDay(conditions);
      if (day) statuses.set(id, day.verdict);
    }
    return statuses;
  }, [view.conditions]);
}
