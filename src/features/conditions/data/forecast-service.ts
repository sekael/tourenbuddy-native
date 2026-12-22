import { z } from 'zod';

import { FORECAST_DAYS, PAST_DAYS, type DayWeather, type Forecast } from '../domain/conditions';

/**
 * Point forecasts from Open-Meteo (free for non-commercial use, CC BY 4.0): MeteoSwiss's ICON-CH1
 * and CH2 (`meteoswiss_icon_seamless`, about 5 days) first, Open-Meteo's `best_match` for the days
 * after; `elevation` corrects the temperatures to each place's height. One request for up to 50
 * places (docs/recommendations.md, "Data sources").
 */
const URL = 'https://api.open-meteo.com/v1/forecast';
const CHUNK = 50;
const TIMEOUT_MS = 15_000;
/**
 * Most reliable first. `best_match` alone stitches DWD's and others' models whose snowpacks disagree
 * (one place: 15, 0, then 76 cm within a week; HE-8), so it only fills the days MeteoSwiss's don't
 * reach. A response for one model has no suffix (`''`).
 */
const MODELS = ['meteoswiss_icon_seamless', 'best_match'] as const;
const SOURCES = [...MODELS.map((m) => `_${m}`), ''];

export type ForecastPoint = { lat: number; lng: number; elevation: number | null };

/**
 * A place as it is asked for: to about 10 m, so the model answers for the tour's own grid cell
 * (rounded to 1 km it could land in the next one: 79 instead of 94 cm on a summit); the height in
 * whole metres. Tour places are planned objectives, not where anyone is (owner, O-15).
 */
export function pointKey(point: ForecastPoint): string {
  const height = point.elevation == null ? 'nan' : String(Math.round(point.elevation));
  return `${point.lat.toFixed(4)},${point.lng.toFixed(4)},${height}`;
}

const series = z.array(z.number().nullable());
// Every variable comes once per model, suffixed with its name (`snowfall_sum_best_match`).
const locationSchema = z.object({
  daily: z.object({ time: z.array(z.string()) }).catchall(series),
  hourly: z.object({ time: z.array(z.string()) }).catchall(series),
});

/** A location's daily or hourly values by name (`time` the days or hours). */
type Values = { time: string[] } & Record<
  string,
  readonly (number | null)[] | string[] | undefined
>;

const at = (values: Values, name: string, source: string, i: number): number | null => {
  const value = values[`${name}${source}`]?.[i];
  return typeof value === 'number' ? value : null;
};

const NEEDED = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_sum',
  'snowfall_sum',
  'wind_gusts_10m_max',
];

/**
 * A location's days, each from the most reliable model that has it whole; a day none has whole is
 * dropped rather than guessed. Past MeteoSwiss's reach the snowpack carries on from its last day,
 * plus the new snow: the other models' own snowpack starts from another one.
 */
// ponytail: carried forward without melt (the thaw factor names warm days); a melt model if days
// 6–7 matter more.
export function toForecast({ daily, hourly }: { daily: Values; hourly: Values }): Forecast {
  const days: DayWeather[] = [];
  let carried: { source: string; cm: number } | null = null;
  daily.time.forEach((day, i) => {
    const source = SOURCES.find((s) => NEEDED.every((name) => at(daily, name, s, i) != null));
    if (source == null) return;
    const get = (name: string) => at(daily, name, source, i)!;
    const noon = hourly.time.indexOf(`${day}T12:00`);
    const depth = noon < 0 ? null : at(hourly, 'snow_depth', source, noon);
    const snowfall = get('snowfall_sum');
    const ownDepth = depth == null ? null : Math.round(depth * 100);
    const snowDepth =
      carried && carried.source !== source ? carried.cm + Math.round(snowfall) : ownDepth;
    if (source === SOURCES[0] && ownDepth != null) carried = { source, cm: ownDepth };
    else if (carried && snowDepth != null) carried = { ...carried, cm: snowDepth };
    const wind = at(daily, 'wind_speed_10m_max', source, i);
    // A gust is never weaker than the wind it blows in, but a model's two daily maxima can say so
    // (ICON-CH at the Simplon, 22 Dec: wind 11, gusts 10 km/h): the wind is then the gusts too
    // (#88 follow-up, round 4, F-G4-gust-below-wind).
    const gusts = Math.max(get('wind_gusts_10m_max'), wind ?? 0);
    // Each value as precise as the app shows it, so it is judged as shown: gusts of 24.6 km/h read
    // "25" and count as 25 (round 11, F-G14-gust-25-shown-mixed).
    days.push({
      day,
      code: get('weather_code'),
      tempMax: Math.round(get('temperature_2m_max')),
      tempMin: Math.round(get('temperature_2m_min')),
      precipitation: Math.round(get('precipitation_sum') * 10) / 10,
      snowfall: Math.round(snowfall),
      gusts: Math.round(gusts),
      wind: wind == null ? null : Math.round(wind),
      windDirection: at(daily, 'wind_direction_10m_dominant', source, i),
      snowDepth,
      freezingLevel: noon < 0 ? null : at(hourly, 'freezing_level_height', source, noon),
      model: source === SOURCES[0] ? 'meteoswiss' : 'other',
    });
  });
  return { days };
}

async function fetchChunk(points: ForecastPoint[]): Promise<Forecast[]> {
  const keys = points.map((p) => pointKey(p).split(','));
  const params = new URLSearchParams({
    latitude: keys.map((k) => k[0]).join(','),
    longitude: keys.map((k) => k[1]).join(','),
    // `nan` for an unknown height: the model's own ground then.
    elevation: keys.map((k) => k[2]).join(','),
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,wind_gusts_10m_max,wind_speed_10m_max,wind_direction_10m_dominant',
    hourly: 'snow_depth,freezing_level_height',
    models: MODELS.join(','),
    timezone: 'Europe/Zurich',
    forecast_days: String(FORECAST_DAYS),
    // The days before too: new snow and rain before the day count (fresh snow, wet trails).
    past_days: String(PAST_DAYS),
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${URL}?${params.toString()}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`Open-Meteo ${response.status}`);
    const body: unknown = await response.json();
    // One place answers with an object, several with a list.
    const list = z.array(locationSchema).parse(Array.isArray(body) ? body : [body]);
    if (list.length !== points.length) throw new Error('Open-Meteo answered for other places');
    return list.map(toForecast);
  } finally {
    clearTimeout(timer);
  }
}

/** Forecasts for `points`, in their order. Throws when the service can't be reached or answers oddly. */
export async function fetchForecasts(points: ForecastPoint[]): Promise<Forecast[]> {
  const chunks: ForecastPoint[][] = [];
  for (let i = 0; i < points.length; i += CHUNK) chunks.push(points.slice(i, i + CHUNK));
  return (await Promise.all(chunks.map(fetchChunk))).flat();
}
