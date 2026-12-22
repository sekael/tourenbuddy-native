import { inPolygon, type Forecast } from './conditions';

/**
 * Snow on the ground at a tour's places today from what measures or maps it, not the weather model
 * alone (owner, 2026-12-21): a weather model's 1 km cell put 97 cm in Simplon Dorf where SLF's map
 * had 5–20 cm and the village's station 30. In order: a station close by (same slope or valley, about
 * the same height: SLF's in Switzerland, AlpineMeteo's abroad), else SLF's snow depth map, the one
 * White Risk shows; ExoLabs, the
 * owner's first choice, needs a licence first (docs/recommendations.md, "Snow depth"). The days
 * after today follow the model's change from there.
 */

/** SLF's snow depth map for a day: nested classes, each the area with at least `cm`. */
export type SnowMap = { day: string; bands: { cm: number; polygons: [number, number][][][] }[] };

/**
 * Who measures a station: SLF's manual stations in Switzerland, AlpineMeteo's network abroad (SLF's
 * automatic IMIS stations are left out, owner 2026-12-21).
 */
export type SnowProvider = 'SLF' | 'AlpineMeteo';

/** A station's snow depth now. */
export type SnowStation = {
  id: string;
  provider: SnowProvider;
  name: string;
  lat: number;
  lng: number;
  elevation: number;
  cm: number;
};

/** Where a place's snow depth today comes from. */
export type SnowSource =
  | {
      kind: 'station';
      day: string;
      cm: number;
      provider: SnowProvider;
      name: string;
      elevation: number;
      km: number;
    }
  /** The map's class at the place: `low` to under `high` cm (null: no upper end). */
  | { kind: 'map'; day: string; low: number; high: number | null };

/** A station counts for a place within this distance and height: the same slope or valley floor. */
export const STATION_KM = 3;
export const STATION_HEIGHT_M = 200;

type Point = { lat: number; lng: number };

/** Kilometres between two points (flat earth: fine over a few km). */
export function distanceKm(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return 6371 * Math.hypot(x, y);
}

/** The station that speaks for a place: close by and at about its height, the nearest first. */
export function stationFor(
  place: Point & { elevation: number | null },
  stations: readonly SnowStation[],
): { station: SnowStation; km: number } | null {
  if (place.elevation == null) return null;
  let best: { station: SnowStation; km: number; score: number } | null = null;
  for (const station of stations) {
    const km = distanceKm(place, station);
    const dh = Math.abs(station.elevation - place.elevation);
    if (km > STATION_KM || dh > STATION_HEIGHT_M) continue;
    // 100 m of height weigh as much as a kilometre away.
    const score = km + dh / 100;
    if (!best || score < best.score) best = { station, km, score };
  }
  return best && { station: best.station, km: best.km };
}

/** The map's class at a point: the deepest class whose area holds it, else under the first. */
export function mapClassAt(point: Point, map: SnowMap): { low: number; high: number | null } {
  const at: [number, number] = [point.lng, point.lat];
  for (let i = map.bands.length - 1; i >= 0; i--) {
    if (map.bands[i]!.polygons.some((rings) => inPolygon(at, rings)))
      return { low: map.bands[i]!.cm, high: map.bands[i + 1]?.cm ?? null };
  }
  return { low: 0, high: map.bands[0]?.cm ?? null };
}

/**
 * Today's source for a place: a station close by, else the map where it covers the place (inside
 * SLF's warning regions: outside them no class means no map, not no snow), else none.
 */
export function snowSourceAt(
  place: Point & { elevation: number | null },
  snow: {
    stations: readonly SnowStation[] | null;
    stationsDay: string | null;
    map: SnowMap | null;
  },
  covered: boolean,
): SnowSource | null {
  const near = snow.stations && snow.stationsDay ? stationFor(place, snow.stations) : null;
  if (near)
    return {
      kind: 'station',
      day: snow.stationsDay!,
      cm: near.station.cm,
      provider: near.station.provider,
      name: near.station.name,
      elevation: near.station.elevation,
      km: near.km,
    };
  if (snow.map && covered)
    return { kind: 'map', day: snow.map.day, ...mapClassAt(place, snow.map) };
  return null;
}

/**
 * A place's forecast with its snow depth set from `source` on the source's day, and the model's
 * change carried to the other days: new snow adds as it falls, settling and melt shrink the pack in
 * proportion (a model's 12 cm loss off 97 cm is not 12 cm off 30). The map's class only corrects the
 * model where it lies outside it.
 */
export function anchorSnow(forecast: Forecast, source: SnowSource | null): Forecast {
  if (!source) return forecast;
  const base = forecast.days.find((d) => d.day === source.day)?.snowDepth;
  if (base == null) return forecast;
  // Under the map's first class (5 cm) the ground counts as bare, as White Risk draws it: the
  // model's 26 cm read 4 cm at Ärnergale's start while Küblis, in the same class, read 0 cm (#88
  // follow-up, round 6, F-G5-snow-free-4cm).
  const target =
    source.kind === 'station'
      ? source.cm
      : source.low === 0
        ? 0
        : Math.min(Math.max(base, source.low), source.high == null ? Infinity : source.high - 1);
  return {
    days: forecast.days.map((d) => {
      if (d.snowDepth == null) return d;
      const m = d.snowDepth;
      const cm = m >= base ? target + (m - base) : (target * m) / base;
      return { ...d, snowDepth: Math.max(0, Math.round(cm)), snowFrom: source };
    }),
  };
}
