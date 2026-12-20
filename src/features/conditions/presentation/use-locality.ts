import { useEffect, useState } from 'react';

import type { Tour } from '@/features/tours/domain/entities/tour';

import { localityAt, type Locality } from '../data/report-links';
import { forecastPlaces, skis } from '../domain/conditions';

// One lookup per place for the session: a tour opened again links at once.
const known = new Map<string, Locality | null>();

/**
 * The postal locality a tour's local forecast is for (MeteoSwiss forecasts per postal code): a ski
 * tour's start (the valley it sets off from), else its goal: a flight's take-off, never the lake it
 * lands at (round 17, F-G5-local-forecast-village). Null outside Switzerland, the link then opening
 * MeteoSwiss's weather page; `undefined` while it is looked up, so the link shows its name at once
 * (F-G5-local-forecast-label-swap).
 */
export function useLocality(tour: Tour): Locality | null | undefined {
  const start = skis(tour) ? forecastPlaces(tour).find((p) => p.role === 'start') : undefined;
  const point = start ?? { ...tour.goal, elevation: tour.elevation };
  const key = `${point.lat.toFixed(4)},${point.lng.toFixed(4)},${point.elevation ?? ''}`;
  const [found, setFound] = useState<{ key: string; locality: Locality | null } | null>(null);
  useEffect(() => {
    if (known.has(key)) return;
    let live = true;
    void localityAt({ lat: point.lat, lng: point.lng }, point.elevation ?? null).then(
      (locality) => {
        known.set(key, locality);
        if (live) setFound({ key, locality });
      },
    );
    return () => {
      live = false;
    };
    // `key` stands for the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (known.has(key)) return known.get(key);
  return found?.key === key ? found.locality : undefined;
}
