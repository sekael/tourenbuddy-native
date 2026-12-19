import { useEffect, useState } from 'react';

import type { Tour } from '@/features/tours/domain/entities/tour';

import { localityAt, type Locality } from '../data/report-links';
import { forecastPlaces } from '../domain/conditions';

// One lookup per place for the session: a tour opened again links at once.
const known = new Map<string, Locality | null>();

/**
 * The postal locality a tour's local forecast is for (MeteoSwiss forecasts per postal code): a ski
 * tour's start (the valley it sets off from), else its goal. Null while unknown or outside
 * Switzerland; the link then opens MeteoSwiss's weather page.
 */
export function useLocality(tour: Tour): Locality | null {
  const start = forecastPlaces(tour).find((p) => p.role === 'start');
  const point = start ?? tour.goal;
  const key = `${point.lat.toFixed(4)},${point.lng.toFixed(4)}`;
  const [found, setFound] = useState<{ key: string; locality: Locality | null } | null>(null);
  useEffect(() => {
    if (known.has(key)) return;
    let live = true;
    void localityAt({ lat: point.lat, lng: point.lng }).then((locality) => {
      known.set(key, locality);
      if (live) setFound({ key, locality });
    });
    return () => {
      live = false;
    };
    // `key` stands for the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return known.get(key) ?? (found?.key === key ? found.locality : null);
}
