import { useEffect, useMemo, useState } from 'react';

import type { Tour } from '@/features/tours/domain/entities/tour';

import type { DayAssessment } from '../domain/conditions';
import { useConditionsStore, useTourConditions } from './stores/conditions-store';

/**
 * A tour's conditions and the day they show (the one picked in the day view or on the chips, else
 * its planned day, else today): one for the detail's summary and its section, so both show the same.
 */
export function useTourReport(tour: Tour | null) {
  const tours = useMemo(() => (tour ? [tour] : []), [tour]);
  const view = useTourConditions(tours);
  const [picked, pickDay] = useState<string | null>(() => useConditionsStore.getState().focusDay);
  // The day view's day holds for this opening only.
  useEffect(() => useConditionsStore.setState({ focusDay: null }), []);
  const conditions = tour ? view.conditions.get(tour.id) : undefined;
  const shown: DayAssessment | null =
    conditions?.kind === 'ready'
      ? (conditions.days.find((d) => d.day === picked) ??
        conditions.days.find((d) => d.day === conditions.planned[0]) ??
        conditions.days[0]!)
      : null;
  return { view, conditions, shown, pickDay };
}

export type TourReport = ReturnType<typeof useTourReport>;
