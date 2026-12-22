import { z } from 'zod';

import { env } from '@/core/env';
import { createLogger } from '@/core/logging/logger';

import { addDays } from '../domain/conditions';
import type { SnowMap, SnowStation } from '../domain/snow';
import alpineMeteoNames from './snow-stations.json';

const log = createLogger('Snow');

/**
 * Snow on the ground today (#88 follow-up, owner 2026-12-21), each loaded whole, so no source
 * learns where a tour is:
 * - SLF's snow depth map (WSL Institute for Snow and Avalanche Research SLF, CC BY 4.0), the one
 *   White Risk shows: six nested classes as GeoJSON, about 200 kB compressed, from November to June,
 *   published around 07:00;
 * - SLF's manual stations in Switzerland (SLF's Measurement API, CC BY 4.0), through the Worker
 *   (`/snow/study-plot/*`): the API sends no CORS headers and, by SLF's terms, isn't sized to serve
 *   each device. The station list and today's readings, about 25 kB;
 * - AlpineMeteo's stations abroad (alpinemeteo.com, data it shows as open; no licence of its own):
 *   every station's snow depth now, about 50 kB compressed, named from the bundled list
 *   (`scripts/snow-stations.mjs`; its Swiss stations, SLF's own, left out).
 */
const TIMEOUT_MS = 20_000;
const MAP_URL = 'https://snow-maps-hs.slf.ch/public/hs/map/HS1D';
const ALPINEMETEO_URL = 'https://alpinemeteo.com/data/hs.json';
const ALPINEMETEO_NAMES = alpineMeteoNames as Record<string, string>;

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

const plotSchema = z.array(
  z.object({
    code: z.string(),
    label: z.string(),
    lat: z.number(),
    lon: z.number(),
    elevation: z.number(),
  }),
);
const plotReadingSchema = z.array(
  z.object({ station_code: z.string(), HS: z.number().nullable().optional() }),
);

/** SLF's manual stations read today: one that didn't report today isn't in SLF's readings. */
async function slfStations(): Promise<SnowStation[]> {
  if (!env.EXPO_PUBLIC_NOTIFY_HOOK_URL) throw new Error('SLF stations: no Worker');
  const base = `${env.EXPO_PUBLIC_NOTIFY_HOOK_URL}/snow/study-plot`;
  const [plots, readings] = await Promise.all([
    get(`${base}/stations`),
    get(`${base}/measurements`),
  ]);
  if (!plots.ok || !readings.ok)
    throw new Error(`SLF stations ${plots.ok ? readings.status : plots.status}`);
  const hs = new Map(plotReadingSchema.parse(readings.body).map((r) => [r.station_code, r.HS]));
  return plotSchema.parse(plots.body).flatMap((p) => {
    const cm = hs.get(p.code);
    return cm != null && cm >= 0
      ? [
          {
            id: p.code,
            provider: 'SLF' as const,
            name: p.label.trim(),
            lat: p.lat,
            lng: p.lon,
            elevation: p.elevation,
            cm: Math.round(cm),
          },
        ]
      : [];
  });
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

/** AlpineMeteo's listed stations (abroad); one not in the bundled list doesn't count. */
async function alpineMeteoStations(): Promise<SnowStation[]> {
  const response = await get(ALPINEMETEO_URL);
  if (!response.ok) throw new Error(`AlpineMeteo ${response.status}`);
  return readingSchema.parse(response.body).flatMap((r) =>
    ALPINEMETEO_NAMES[r._internalid] && r._hs != null && r._hs >= 0
      ? [
          {
            id: r._internalid,
            provider: 'AlpineMeteo' as const,
            name: ALPINEMETEO_NAMES[r._internalid]!,
            lat: r._latitude,
            lng: r._longitude,
            elevation: r._altitude,
            cm: Math.round(r._hs),
          },
        ]
      : [],
  );
}

/**
 * Every station's snow depth now. Each network alone still counts (AlpineMeteo down leaves
 * Switzerland's stations); fails only when both do.
 */
export async function fetchSnowStations(): Promise<SnowStation[]> {
  const results = await Promise.allSettled([slfStations(), alpineMeteoStations()]);
  const failed = results.flatMap((r) => (r.status === 'rejected' ? [r.reason as Error] : []));
  if (failed.length === results.length) throw new Error(failed.map((e) => e.message).join('; '));
  failed.forEach((error) => log.warn('Snow stations partly unavailable', error));
  return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
}
