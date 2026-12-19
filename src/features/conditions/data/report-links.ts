import { z } from 'zod';

import HEIGHTS from './meteoswiss-heights.json';

/**
 * Where a recommendation's reports live (#88): the official pages a user digs into. MeteoSwiss's
 * local forecast is per postal code, so a place is first looked up in swisstopo's official
 * directory of localities, and only when the user opens the link.
 */
const TIMEOUT_MS = 10_000;

export const SLF_BULLETIN = {
  de: 'https://www.slf.ch/de/lawinenbulletin-und-schneesituation/',
  en: 'https://www.slf.ch/en/avalanche-bulletin-and-snow-situation/',
};
export const SLF_SNOW_MAPS = {
  de: 'https://www.slf.ch/de/lawinenbulletin-und-schneesituation/schneekarten/',
  en: 'https://www.slf.ch/en/avalanche-bulletin-and-snow-situation/snow-maps/',
};
export const METEOSWISS_WEATHER = {
  de: 'https://www.meteoschweiz.admin.ch/wetter.html',
  en: 'https://www.meteoswiss.admin.ch/weather.html',
};
export const OPEN_METEO = 'https://open-meteo.com/';

export const pick = <T>(links: { de: T; en: T }, language: string) =>
  language.startsWith('de') ? links.de : links.en;

/**
 * MeteoSwiss's page name for a locality: "Château-d'Oex" → chateau-d-oex, "St. Moritz" → st-moritz,
 * "Sils/Segl Maria" → sils-maria, "Biel/Bienne" → biel-bienne. A guess at their rule, so the native
 * app checks the page before opening it.
 */
export function meteoSwissSlug(name: string): string {
  const [first, ...rest] = name.split('/');
  const other = rest.join('/');
  const joined = other.includes(' ')
    ? `${first} ${other.slice(other.indexOf(' ') + 1)}`
    : rest.length
      ? `${first}-${other}`
      : name;
  return joined
    .replace(/ä/gi, 'ae')
    .replace(/ö/gi, 'oe')
    .replace(/ü/gi, 'ue')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const localitySchema = z.object({
  results: z.array(
    z.object({
      attributes: z.object({
        plz: z.number(),
        zusziff: z.string().optional(),
        langtext: z.string(),
      }),
    }),
  ),
});

/** A postal locality, and the height MeteoSwiss forecasts it for (m; null when unknown). */
export type Locality = { plz: number; name: string; height: number | null };

const heights: Record<string, number> = HEIGHTS;

/**
 * The postal locality at a point (swisstopo), with its height from MeteoSwiss's list of forecast
 * places (`scripts/meteoswiss-heights.mjs`: postal code and additional digits, 381600 Lütschental);
 * null outside Switzerland or when unreachable.
 */
export async function localityAt(point: { lng: number; lat: number }): Promise<Locality | null> {
  const params = new URLSearchParams({
    geometryType: 'esriGeometryPoint',
    geometry: `${point.lng.toFixed(5)},${point.lat.toFixed(5)}`,
    sr: '4326',
    layers: 'all:ch.swisstopo-vd.ortschaftenverzeichnis_plz',
    tolerance: '0',
    returnGeometry: 'false',
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(
      `https://api3.geo.admin.ch/rest/services/api/MapServer/identify?${params.toString()}`,
      { signal: controller.signal },
    );
    if (!response.ok) return null;
    const [first] = localitySchema.parse(await response.json()).results;
    if (!first) return null;
    const { plz, zusziff, langtext } = first.attributes;
    const id = `${plz}${(zusziff ?? '00').padStart(2, '0')}`;
    return { plz, name: langtext, height: heights[id] ?? null };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** MeteoSwiss's local forecast page for a locality, in the app's language. */
export function meteoSwissLocalUrl(
  locality: { plz: number; name: string },
  language: string,
): string {
  const slug = meteoSwissSlug(locality.name);
  return language.startsWith('de')
    ? `https://www.meteoschweiz.admin.ch/lokalprognose/${slug}/${locality.plz}.html`
    : `https://www.meteoswiss.admin.ch/local-forecasts/${slug}/${locality.plz}.html`;
}
