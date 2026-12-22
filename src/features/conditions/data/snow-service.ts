import { z } from 'zod';

import { addDays } from '../domain/conditions';
import type { SnowMap, SnowStation } from '../domain/snow';
import stationNames from './snow-stations.json';

/**
 * Snow on the ground today (#88 follow-up, owner 2026-12-21), each loaded whole, so neither source
 * learns where a tour is:
 * - SLF's snow depth map (WSL Institute for Snow and Avalanche Research SLF, CC BY 4.0), the one
 *   White Risk shows: six nested classes as GeoJSON, about 200 kB compressed, from November to June,
 *   published around 07:00;
 * - AlpineMeteo's stations' readings (alpinemeteo.com, shown as open data): every station's snow
 *   depth now, about 50 kB compressed, named from the bundled list (`scripts/snow-stations.mjs`,
 *   SLF's IMIS stations left out).
 */
const TIMEOUT_MS = 20_000;
const MAP_URL = 'https://snow-maps-hs.slf.ch/public/hs/map/HS1D';
const STATIONS_URL = 'https://alpinemeteo.com/data/hs.json';
const NAMES = stationNames as Record<string, string>;

/** The answer's status and body, both within the timeout: a body that stalls fails too. */
async function get(url: string): Promise<{ status: number; ok: boolean; body: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return {
      status: response.status,
      ok: response.ok,
      body: response.ok ? await response.json() : null,
    };
  } finally {
    clearTimeout(timer);
  }
}

const position = z.tuple([z.number(), z.number()]).rest(z.number());
const mapSchema = z.object({
  features: z.array(
    z.object({
      properties: z.object({ value: z.number() }),
      geometry: z.object({
        type: z.literal('MultiPolygon'),
        coordinates: z.array(z.array(z.array(position))),
      }),
    }),
  ),
});

/**
 * The map of `today`, else of the day before (before it is out in the morning); null when neither
 * exists (summer). Throws when the service can't be reached or answers oddly.
 */
export async function fetchSnowMap(today: string): Promise<SnowMap | null> {
  for (const day of [today, addDays(today, -1)]) {
    const response = await get(`${MAP_URL}/${day}/geojson`);
    if (response.status === 404) continue;
    if (!response.ok) throw new Error(`SLF snow map ${response.status}`);
    const { features } = mapSchema.parse(response.body);
    const bands = features
      .map((f) => ({
        cm: f.properties.value,
        polygons: f.geometry.coordinates.map((polygon) =>
          polygon.map((ring) => ring.map(([lng, lat]) => [lng, lat] as [number, number])),
        ),
      }))
      .sort((a, b) => a.cm - b.cm);
    return { day, bands };
  }
  return null;
}

const readingSchema = z.array(
  z.object({
    _internalid: z.string(),
    _latitude: z.number(),
    _longitude: z.number(),
    _altitude: z.number(),
    _hs: z.number().nullable().optional(),
  }),
);

/** Every listed station's snow depth now; a station not in the bundled list doesn't count. */
export async function fetchSnowStations(): Promise<SnowStation[]> {
  const response = await get(STATIONS_URL);
  if (!response.ok) throw new Error(`AlpineMeteo ${response.status}`);
  return readingSchema.parse(response.body).flatMap((r) =>
    NAMES[r._internalid] && r._hs != null && r._hs >= 0
      ? [
          {
            id: r._internalid,
            name: NAMES[r._internalid]!,
            lat: r._latitude,
            lng: r._longitude,
            elevation: r._altitude,
            cm: Math.round(r._hs),
          },
        ]
      : [],
  );
}
