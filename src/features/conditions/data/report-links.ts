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

/** About 500 m around a place: the localities a take-off on a postal border lies between. */
const NEAR_DEG = 0.005;

/**
 * The postal locality for a place (swisstopo), with its height from MeteoSwiss's list of forecast
 * places (`scripts/meteoswiss-heights.mjs`: postal code and additional digits, 381600 Lütschental);
 * null outside Switzerland or when unreachable. With the place's elevation, the locality within
 * about 500 m whose forecast height comes nearest it: a take-off on the ridge between Beatenberg
 * (1097 m) and Merligen (581 m) gets Beatenberg's, not the lake's (round 17,
 * F-G5-local-forecast-village); a valley start keeps its village's.
 */
export async function localityAt(
  point: { lng: number; lat: number },
  elevation: number | null = null,
): Promise<Locality | null> {
  const near = elevation != null;
  const params = new URLSearchParams({
    geometryType: 'esriGeometryPoint',
    geometry: `${point.lng.toFixed(5)},${point.lat.toFixed(5)}`,
    sr: '4326',
    layers: 'all:ch.swisstopo-vd.ortschaftenverzeichnis_plz',
    returnGeometry: 'false',
    // The tolerance is in pixels of a map: 50 pixels of 0.0001° make about 500 m.
    ...(near
      ? {
          tolerance: '50',
          mapExtent: [
            point.lng - NEAR_DEG * 2,
            point.lat - NEAR_DEG * 2,
            point.lng + NEAR_DEG * 2,
            point.lat + NEAR_DEG * 2,
          ]
            .map((n) => n.toFixed(5))
            .join(','),
          imageDisplay: '200,200,96',
        }
      : { tolerance: '0' }),
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(
      `https://api3.geo.admin.ch/rest/services/api/MapServer/identify?${params.toString()}`,
      { signal: controller.signal },
    );
    if (!response.ok) return null;
    const found = localitySchema.parse(await response.json()).results.map(({ attributes }) => {
      const { plz, zusziff, langtext } = attributes;
      const id = `${plz}${(zusziff ?? '00').padStart(2, '0')}`;
      return { plz, name: langtext, height: heights[id] ?? null };
    });
    if (!near) return found[0] ?? null;
    const off = (l: Locality) => (l.height == null ? Infinity : Math.abs(l.height - elevation));
    return found.reduce<Locality | null>(
      (best, l) => (!best || off(l) < off(best) ? l : best),
      null,
    );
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
