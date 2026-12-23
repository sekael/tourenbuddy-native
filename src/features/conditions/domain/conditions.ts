import { seasonsForDates, type Season } from '@/features/tours/data/models/season';
import type { TourType } from '@/features/tours/data/models/tour-type';
import { isSameGoal } from '@/features/tours/domain/distance';
import type { Tour } from '@/features/tours/domain/entities/tour';

import { strictest, type Limit, type LimitKey, type LimitOverrides } from './limits';
import { dayScore, nearness, nearnessUnder, type WeightKey } from './score';
import type { SnowSource } from './snow';

/**
 * Tour recommendations (#88): a rule engine that turns point forecasts and the SLF avalanche
 * bulletin into a verdict per tour and day, with the factors behind it, and groups the user's tours
 * into SLF areas per day ("where to go today"). Plain rules, so every verdict can say why
 * (docs/recommendations.md, "Rules": the thresholds, set with the expert panel and the owner). No
 * React, no fetching: the data layer brings forecasts, bulletin and region outlines; the
 * presentation words the factors.
 */

/** Days the forecast covers, today included: MeteoSwiss's own models reach about 5, a week stays plausible. */
export const FORECAST_DAYS = 7;
/** Days before today the forecast brings along: rain and snow of the days before count. */
export const PAST_DAYS = 3;

/** One local day (Europe/Zurich) of the forecast at a place, at the place's height. */
export type DayWeather = {
  /** `YYYY-MM-DD`. */
  day: string;
  /** WMO weather code (0 clear … 95–99 thunderstorm). */
  code: number;
  tempMax: number;
  tempMin: number;
  /** mm, rain and melted snow. */
  precipitation: number;
  /** cm of new snow. */
  snowfall: number;
  /** Strongest gusts, km/h. */
  gusts: number;
  /** Strongest mean wind, km/h, and where the wind mostly comes from (degrees); null when unknown. */
  wind?: number | null;
  windDirection?: number | null;
  /** cm on the ground at noon; null when the model has none. */
  snowDepth: number | null;
  /**
   * Where `snowDepth` comes from when not the model alone: today's measurement or map, carried to the
   * other days by the model's change (`anchorSnow`).
   */
  snowFrom?: SnowSource;
  /** Whose forecast the day is: MeteoSwiss's model, or other models past its reach. */
  model?: WeatherModel;
  /** Height of the 0 °C line at noon, m; null when unknown. */
  freezingLevel: number | null;
};

/** A place's days, the days before today first. */
export type Forecast = { days: DayWeather[] };

/** MeteoSwiss's ICON-CH (about 5 days), or Open-Meteo's other models after it. */
export type WeatherModel = 'meteoswiss' | 'other';

/** Where a forecast is for: the goal always, the start when set, a ski tour's end as well. */
export type PlaceRole = 'goal' | 'start' | 'end';

export type ForecastPlace = { role: PlaceRole; lat: number; lng: number; elevation: number | null };

export type DangerLevel = 1 | 2 | 3 | 4 | 5;

export type AvalancheRating = {
  level: DangerLevel;
  /** SLF's step within the level ("3−", "3=", "3+"); null when the bulletin gives none. */
  subdivision: 'minus' | 'neutral' | 'plus' | null;
  /** Avalanche problems as SLF names them (`wind_slab`, …), in the bulletin's order. */
  problems: string[];
  /** Where the danger applies, in SLF's own words, one line per problem. */
  coreZones: string[];
};

/** The bulletin's word on one warning region; `rating` null where SLF rates no danger. */
export type RegionRating = { name: string; rating: AvalancheRating | null };

export type Bulletin = {
  /** The local day the ratings hold for (`YYYY-MM-DD`): the next day once published at 17:00. */
  day: string;
  /** When it was published, and when SLF plans the next one (ISO); null when unknown. */
  published: string | null;
  nextUpdate: string | null;
  /** By SLF region id (`CH-4232`). */
  regions: Record<string, RegionRating>;
};

/** Region outlines by SLF id: each polygon its outer ring, then its holes; points [lng, lat]. */
export type RegionOutlines = Record<string, [number, number][][][]>;

export type Severity = 'good' | 'info' | 'caution' | 'bad';

/** How a tour's activities meet snow underfoot: skis want it, boots, tyres and hands don't. */
export type SnowNeed = 'snow' | 'trail' | 'bike' | 'rock' | null;

/**
 * Where the sky, the precipitation or the wind was judged when not at the goal: a flight or ride
 * crosses valleys, and its worst place decides (owner, 2026-12-19, O-19).
 */
type AirPlace = { at?: PlaceRole; elevation?: number | null };

type AirFactor = Extract<Factor, { kind: 'sky' | 'precipitation' | 'wind' }>;

export type Factor =
  | ({
      kind: 'sky';
      severity: Severity;
      code: number;
      /** The day's precipitation, so "rain" never sits above "no precipitation". */
      mm: number;
      tempMin: number;
      tempMax: number;
      freezingLevel: number | null;
    } & AirPlace)
  | ({
      kind: 'precipitation';
      severity: Severity;
      mm: number;
      snowCm: number;
      cold: boolean;
      /** Skis: the snow in it, not the rain, makes the day mixed or poor. */
      snowy: boolean;
      /** A flight: its note speaks of flying, not of wet paths (round 18). */
      flying: boolean;
    } & AirPlace)
  | ({
      kind: 'wind';
      severity: Severity;
      gusts: number;
      mean: number | null;
      direction: number | null;
      /** Whose limits: flying, ridges (running, climbing, mountaineering, skis), riding or walking. */
      for: 'flying' | 'ridge' | 'riding' | 'walking';
    } & AirPlace)
  /** Snow on the ground at one place: a ski tour's start and end, else the goal. */
  | {
      kind: 'snowCover';
      severity: Severity;
      cm: number;
      need: SnowNeed;
      at: PlaceRole;
      elevation: number | null;
      /** A station's reading or SLF's map; absent: the weather model's own snow. */
      source?: SnowSource;
      /** The start, where a round trip also ends: its line names both (F-G5-end-place-missing). */
      alsoEnd?: true;
    }
  | { kind: 'thaw'; severity: 'caution'; tempMax: number; at: PlaceRole }
  /** New snow on the day and the day before, for skis: powder, and fresh avalanche load. */
  | { kind: 'freshSnow'; severity: Severity; cm: number }
  /** Snowfall in strong wind, for skis: no sight, wind slab, cold (O-4). */
  | { kind: 'snowWind'; severity: 'bad'; gusts: number; cm: number }
  /** New snow on trails, rock or a high route, the day before and the day itself. */
  | { kind: 'newSnow'; severity: Severity; cm: number; need: SnowNeed | 'alpine' }
  /** Below freezing on wet ground: verglas on trails and rock. */
  | { kind: 'ice'; severity: 'caution'; tempMin: number }
  /** Rain before the day: wet, slippery trails for bikes (`days` 1 or 3). */
  | { kind: 'wetBefore'; severity: Severity; mm: number; days: number }
  | { kind: 'heat'; severity: Severity; tempMax: number; at: PlaceRole }
  /** The 0 °C line above the goal: wet snow, rockfall, soft snow bridges. */
  | { kind: 'freezingAbove'; severity: 'caution'; level: number }
  /**
   * The danger level of the goal's region; `from` the bulletin's day when it is carried over to a
   * day the newest bulletin doesn't cover yet (owner, 2026-12-17).
   */
  | {
      kind: 'avalanche';
      severity: Severity;
      region: string;
      rating: AvalancheRating;
      from: string | null;
    }
  /** No rating for the place: a region without one (`region`), or outside the bulletin. */
  | { kind: 'avalancheNone'; severity: 'info'; region: string | null }
  | { kind: 'avalancheUnavailable'; severity: 'caution' }
  /** The tour is kept for other seasons than this day's (an undated tour only). */
  | { kind: 'season'; severity: 'bad'; seasons: Season[] }
  /** No activity saved: judged as on foot. */
  | { kind: 'noActivity'; severity: 'info' };

export type Verdict = 'good' | 'mixed' | 'poor';

/**
 * A day for a tour: its verdict (the worst factor), its score out of 100 within the verdict's range
 * (O-21: `score.ts`), and every factor behind them.
 */
export type DayAssessment = {
  day: string;
  verdict: Verdict;
  score: number;
  factors: Factor[];
  /** Whose forecast the weather factors come from (the goal's), for their source notes. */
  model?: WeatherModel;
};

export type TourConditions =
  /** Done: nothing to recommend. */
  | { kind: 'none' }
  /** A forecast it needs is missing (loading, or the load failed: the store tells which). */
  | { kind: 'pending' }
  /**
   * Every forecast day from today; `planned` the planned days among them, `plannedLater` the
   * first planned day when the plan lies beyond the forecast.
   */
  | { kind: 'ready'; days: DayAssessment[]; planned: string[]; plannedLater: string | null };

// Activities, as the rules group them (docs/recommendations.md, "Rules").
const SNOW_ACTIVITIES = new Set<TourType>([
  'skiing',
  'snowboarding',
  'skitour',
  'splitboarding',
  'ski-mountaineering',
]);
/** On foot or wheels, wanting bare ground: an untyped tour counts as a hike. */
const DRY_ACTIVITIES = new Set<TourType>(['hiking', 'trailrunning', 'mountain-biking', 'climbing']);
/** Off-piste on snow: the avalanche bulletin always matters. */
const AVALANCHE_TERRAIN = new Set<TourType>([
  'skitour',
  'splitboarding',
  'ski-mountaineering',
  'mountaineering',
]);
/** Ridges and summits, moving fast or with hands on rock: lower gust limits. */
const RIDGE_ACTIVITIES = new Set<TourType>([
  ...SNOW_ACTIVITIES,
  'trailrunning',
  'climbing',
  'mountaineering',
]);
/** Snow on the ground (cm) from which a tour on the snowpack is avalanche terrain. */
const AVALANCHE_SNOW_CM = 30;
const THUNDER_CODES = new Set([95, 96, 99]);
const FOG_CODES = new Set([45, 48]);
const SHOWER_CODES = new Set([80, 81, 82, 85, 86]);
/** Open-Meteo's snow per water: 7 cm of snow are 10 mm of precipitation. */
const SNOW_CM_PER_MM = 0.7;
const SEVERITY_RANK: Record<Severity, number> = { good: 0, info: 0, caution: 1, bad: 2 };
const VERDICTS: Verdict[] = ['good', 'mixed', 'poor'];

/** A value against a limit (`limits.ts`): from `caution` mixed, from `bad` poor; null never. */
const tiered = (value: number, { caution, bad }: Limit): Severity =>
  bad != null && value >= bad ? 'bad' : caution != null && value >= caution ? 'caution' : 'good';
/** A ski base against its limit: under `bad` poor, under `caution` mixed. */
const under = (value: number, { caution, bad }: Limit): Severity =>
  bad != null && value < bad ? 'bad' : caution != null && value < caution ? 'caution' : 'good';

/** A tour on skis or a board: its snow counts at every place. */
export const skis = (tour: Tour) => tour.tourTypes.some((type) => SNOW_ACTIVITIES.has(type));
const has = (tour: Tour, type: TourType) => tour.tourTypes.includes(type);
/** A flight or a ride: it crosses valleys, so the weather counts at every place (O-19). */
const crosses = (tour: Tour) => has(tour, 'paragliding') || has(tour, 'mountain-biking');
/** On foot (an untyped tour too), with neither skis nor wings. */
const onFoot = (tour: Tour) =>
  !skis(tour) &&
  (tour.tourTypes.length === 0 || tour.tourTypes.some((type) => DRY_ACTIVITIES.has(type)));

/** `YYYY-MM-DD` of a day-precision date (tour dates are UTC midnight). */
export const dayKey = (date: Date) => date.toISOString().slice(0, 10);

/** The local calendar day of `now` (`YYYY-MM-DD`): the device's, as the forecast's days. */
export const localDayKey = (now: Date) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return dayKey(date);
}

/**
 * Where a tour needs a forecast, each at its own height: its goal; its start (the valley it sets off
 * from: snow for skis, heat for boots); and its end when it is somewhere else, for skis since snow
 * differs from valley to valley and the lowest snow decides (owner, 2026-12-17), for a flight or a
 * ride since it lands or finishes in other weather (owner, 2026-12-19, O-19).
 */
export function forecastPlaces(tour: Tour): ForecastPlace[] {
  const places: ForecastPlace[] = [
    { role: 'goal', lat: tour.goal.lat, lng: tour.goal.lng, elevation: tour.elevation },
  ];
  const { startPoint: start, endPoint: end } = tour;
  if (start && (skis(tour) || !isSameGoal(start, tour.goal)))
    places.push({ role: 'start', ...start, elevation: tour.startPointElevation ?? null });
  if (
    (skis(tour) || crosses(tour)) &&
    end &&
    !(start && isSameGoal(start, end)) &&
    !isSameGoal(end, tour.goal)
  )
    places.push({ role: 'end', ...end, elevation: tour.endPointElevation ?? null });
  return places;
}

/**
 * Where snow is judged: for skis at every place of the tour, start, goal and end, the lowest
 * deciding (owner, 2026-12-18, O-8); for every other activity at the goal.
 */
function snowRoles(tour: Tour, places: readonly ForecastPlace[]): PlaceRole[] {
  if (!skis(tour)) return ['goal'];
  return (['start', 'goal', 'end'] as const).filter((role) => places.some((p) => p.role === role));
}

/** What snow underfoot means for a tour (null: it doesn't count, as for flying or crampons). */
function snowNeed(tour: Tour): SnowNeed {
  if (skis(tour)) return 'snow';
  if (!onFoot(tour)) return null;
  if (has(tour, 'mountain-biking')) return 'bike';
  if (has(tour, 'climbing')) return 'rock';
  return 'trail';
}

/** Whether [lng, lat] lies in the polygon (even-odd rule: a hole cancels its outer ring). */
export function inPolygon([x, y]: [number, number], rings: [number, number][][]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!;
      const [xj, yj] = ring[j]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** The SLF warning region a point lies in (`CH-4232`), or null outside all of them. */
export function regionAt(
  point: { lng: number; lat: number },
  outlines: RegionOutlines,
): string | null {
  const at: [number, number] = [point.lng, point.lat];
  for (const [id, polygons] of Object.entries(outlines))
    if (polygons.some((rings) => inPolygon(at, rings))) return id;
  return null;
}

/** The area a region belongs to: SLF's own grouping, one level up (`CH-4232` → `CH-423`, Simplon). */
export const areaOfRegion = (region: string) => region.slice(0, 6);

/** The weather on one day at each place a tour needs, and the goal's days before (latest first). */
export type DayInput = {
  goal: DayWeather;
  before: DayWeather[];
  start?: DayWeather;
  end?: DayWeather;
};

/**
 * Whether the bulletin matters to a tour on a day with this much snow on the ground: any sport on
 * the snowpack can trigger an avalanche, only flying can't (owner, 2026-12-19, O-20).
 */
export function inAvalancheTerrain(tour: Tour, snowCm: number): boolean {
  const types = tour.tourTypes;
  if (types.some((type) => AVALANCHE_TERRAIN.has(type))) return true;
  const onSnowpack = types.length === 0 || types.some((type) => type !== 'paragliding');
  return snowCm >= AVALANCHE_SNOW_CM && onSnowpack;
}

function avalancheFactor(
  bulletin: Bulletin | null,
  region: string | null,
  day: string,
  limit: Limit,
): Factor {
  if (!bulletin) return { kind: 'avalancheUnavailable', severity: 'caution' };
  // No ratings: no bulletin in force (summer, or last season's).
  if (Object.keys(bulletin.regions).length === 0)
    return { kind: 'avalancheNone', severity: 'info', region: null };
  const entry = region ? bulletin.regions[region] : undefined;
  if (!entry?.rating)
    return { kind: 'avalancheNone', severity: 'info', region: entry?.name ?? null };
  const { level } = entry.rating;
  // Moderate is where most tours happen: said, but by default no reason to advise against the day
  // (owner, 2026-12-17).
  const judged = tiered(level, limit);
  const severity: Severity = judged === 'good' && level >= 2 ? 'info' : judged;
  // A day the newest bulletin doesn't cover takes its rating until the next one is out (owner, 2026-12-17).
  return {
    kind: 'avalanche',
    severity,
    region: entry.name,
    rating: entry.rating,
    from: day === bulletin.day ? null : bulletin.day,
  };
}

/** The verdict for one tour on one day, and every factor behind it, by the user's limits. */
export function assessDay(
  tour: Tour,
  input: DayInput,
  bulletin: Bulletin | null,
  region: string | null,
  overrides?: LimitOverrides | null,
): DayAssessment {
  const { goal, before } = input;
  // Each factor by the strictest of the activities it is for: the snow of skis by the ski
  // activities, the trail's by the others (an untyped tour: a hike).
  const skiTypes = tour.tourTypes.filter((type) => SNOW_ACTIVITIES.has(type));
  const otherTypes = tour.tourTypes.filter((type) => !SNOW_ACTIVITIES.has(type));
  const limit = (key: LimitKey, types: readonly TourType[] = tour.tourTypes) =>
    strictest(types, key, overrides);
  const previous = before[0] ?? null;
  const needsSnow = skis(tour);
  const foot = onFoot(tour);
  const flying = has(tour, 'paragliding');
  const climbing = has(tour, 'climbing');
  const alpine = has(tour, 'mountaineering');
  const need = snowNeed(tour);
  // How near each weighed factor comes to its limit, for the score (O-21).
  const near: Partial<Record<WeightKey, number>> = {};
  const bump = (key: WeightKey, value: number) => {
    near[key] = Math.max(near[key] ?? 0, value);
  };
  const bySeverity = (severity: Severity) =>
    severity === 'bad' ? 2 : severity === 'caution' ? 1 : 0;

  const rain = limit('precipitation');
  const gusts = limit('gusts');
  const snowfall = limit('snowfall', skiTypes);
  const windFor = flying
    ? 'flying'
    : tour.tourTypes.some((t) => RIDGE_ACTIVITIES.has(t))
      ? 'ridge'
      : has(tour, 'mountain-biking') && !has(tour, 'hiking')
        ? 'riding'
        : 'walking';
  /** The sky, the precipitation and the wind of one place's day, each with its nearness. */
  const airOf = (w: DayWeather): [AirFactor, number][] => {
    // Cold rain chills someone moving light: half the limit when the day stays at or below 5 °C.
    const cold = foot && w.tempMax <= 5;
    const wetFrom = rain.caution != null && cold ? rain.caution / 2 : rain.caution;
    // On skis rain and snowfall each by their own limit: snowfall is not optimal at most by
    // default, and stays good up to 10 mm (owner, 2026-12-18, O-4 and O-12).
    const snowMm = needsSnow ? Math.min(w.precipitation, w.snowfall / SNOW_CM_PER_MM) : 0;
    const byRain: Severity = needsSnow
      ? tiered(w.precipitation - snowMm, rain)
      : rain.bad != null && w.precipitation >= rain.bad
        ? 'bad'
        : wetFrom != null && w.precipitation >= wetFrom
          ? 'caution'
          : 'good';
    const bySnow: Severity = needsSnow ? tiered(snowMm, snowfall) : 'good';
    const sky: Severity = THUNDER_CODES.has(w.code)
      ? 'bad'
      : flying && FOG_CODES.has(w.code)
        ? 'bad'
        : (climbing || alpine) && SHOWER_CODES.has(w.code)
          ? 'caution'
          : w.code <= 2
            ? 'good'
            : 'info';
    return [
      [
        {
          kind: 'sky',
          severity: sky,
          code: w.code,
          mm: w.precipitation,
          tempMin: w.tempMin,
          tempMax: w.tempMax,
          freezingLevel: w.freezingLevel,
        },
        bySeverity(sky),
      ],
      [
        {
          kind: 'precipitation',
          severity: SEVERITY_RANK[bySnow] > SEVERITY_RANK[byRain] ? bySnow : byRain,
          mm: w.precipitation,
          snowCm: w.snowfall,
          cold:
            cold &&
            wetFrom != null &&
            w.precipitation >= wetFrom &&
            w.precipitation < (rain.caution ?? Infinity),
          snowy: SEVERITY_RANK[bySnow] > SEVERITY_RANK[byRain],
          flying,
        },
        needsSnow
          ? Math.max(nearness(w.precipitation - snowMm, rain), nearness(snowMm, snowfall))
          : nearness(w.precipitation, { caution: wetFrom, bad: rain.bad }),
      ],
      [
        {
          kind: 'wind',
          severity: tiered(w.gusts, gusts),
          gusts: w.gusts,
          mean: w.wind ?? null,
          direction: w.windDirection ?? null,
          for: windFor,
        },
        nearness(w.gusts, gusts),
      ],
    ];
  };
  // The air at the goal. A flight or a ride crosses valleys: its precipitation and gusts at each of
  // its places, named, so a calm landing shows it was looked at too; its sky at the worst of them
  // (owner, 2026-12-19, O-19; rounds 11: F-G14-landing-weather-hidden, F-G15-bike-end-weather-missing).
  const places = forecastPlaces(tour);
  const perPlace = crosses(tour);
  const airAt = (perPlace ? (['start', 'goal', 'end'] as const) : (['goal'] as const)).flatMap(
    (role) => {
      const weather = input[role];
      if (!weather) return [];
      const elevation = places.find((p) => p.role === role)?.elevation ?? null;
      return [
        airOf(weather).map(([f, n]): [AirFactor, number, PlaceRole] => [
          perPlace ? { ...f, at: role, elevation } : f,
          n,
          role,
        ]),
      ];
    },
  );
  const airKeys = ['sky', 'precipitation', 'wind'] as const;
  const factors: Factor[] = airKeys.flatMap((key, i) => {
    const items = airAt.map((place) => place[i]!);
    for (const [, n] of items) bump(key, n);
    if (perPlace && key !== 'sky') return items.map(([f]) => f);
    // The worst place, then the nearest to its limit; equal, the goal.
    const [factor] = items.reduce((worst, item) => {
      const rank = SEVERITY_RANK[item[0].severity] - SEVERITY_RANK[worst[0].severity];
      const near = item[1] - worst[1];
      return rank > 0 || (rank === 0 && (near > 0 || (near === 0 && item[2] === 'goal')))
        ? item
        : worst;
    });
    return [factor];
  });
  if (tour.tourTypes.length === 0) factors.push({ kind: 'noActivity', severity: 'info' });

  // Snow underfoot: for skis at start, goal and end (each in its own valley), else at the goal.
  const snowAt = snowRoles(tour, places)
    .map((role) => ({ role, weather: input[role], place: places.find((p) => p.role === role) }))
    .filter(
      (s): s is { role: PlaceRole; weather: DayWeather; place: ForecastPlace } => !!s.weather,
    );
  if (need) {
    for (const { role, weather, place } of snowAt) {
      if (weather.snowDepth == null) continue;
      const cm = weather.snowDepth;
      bump(
        'snowCover',
        need === 'snow'
          ? nearnessUnder(cm, limit('snowCover', skiTypes))
          : nearness(cm, limit('snowCover', otherTypes)),
      );
      factors.push({
        kind: 'snowCover',
        // Skis want a base; boots, tyres and hands want bare ground.
        severity:
          need === 'snow'
            ? under(cm, limit('snowCover', skiTypes))
            : tiered(cm, limit('snowCover', otherTypes)),
        cm,
        need,
        at: role,
        elevation: place.elevation,
        ...(weather.snowFrom && { source: weather.snowFrom }),
        ...(role === 'start' &&
          tour.startPoint &&
          tour.endPoint &&
          isSameGoal(tour.startPoint, tour.endPoint) && { alsoEnd: true as const }),
      });
    }
  }

  const newCm = goal.snowfall + (previous?.snowfall ?? 0);
  if (needsSnow) {
    // Above freezing at the warmest (lowest) snow place: wet, heavy snow and wet-snow avalanches.
    const warmest = snowAt.reduce<{ role: PlaceRole; weather: DayWeather } | null>(
      (w, s) => (!w || s.weather.tempMax > w.weather.tempMax ? s : w),
      null,
    );
    const thawLimit = limit('thaw', skiTypes);
    const thaw = thawLimit.caution;
    if (warmest) bump('warmth', nearness(warmest.weather.tempMax, thawLimit, 'temperature'));
    if (warmest && thaw != null && warmest.weather.tempMax >= thaw)
      factors.push({
        kind: 'thaw',
        severity: 'caution',
        tempMax: warmest.weather.tempMax,
        at: warmest.role,
      });
    // New snow: powder for skis, and the classic avalanche trigger the bulletin lags a day behind.
    // Said from 10 cm; by default at most mixed, and a powder day may be good (O-4).
    const fresh = limit('newSnow', skiTypes);
    bump('newSnow', nearness(newCm, fresh));
    if (newCm >= Math.min(10, fresh.caution ?? 10, fresh.bad ?? 10)) {
      const severity = tiered(newCm, fresh);
      factors.push({
        kind: 'freshSnow',
        severity: severity === 'good' ? 'info' : severity,
        cm: newCm,
      });
    }
    // Snowing in strong wind: no sight and wind slab building, the day turns poor (O-4).
    const blizzard = limit('snowWind', skiTypes).bad;
    if (blizzard != null && goal.snowfall >= 1 && goal.gusts >= blizzard) {
      factors.push({ kind: 'snowWind', severity: 'bad', gusts: goal.gusts, cm: goal.snowfall });
      bump('sky', 2);
    }
  }
  if (foot && need) {
    // New snow on trails and rock, the day before and the day itself. Rock wants none at all.
    const severity = tiered(newCm, limit('newSnow', otherTypes));
    bump('newSnow', nearness(newCm, limit('newSnow', otherTypes)));
    if (newCm >= 1 && severity !== 'good')
      factors.push({ kind: 'newSnow', severity, cm: newCm, need });
  } else if (alpine && !needsSnow) {
    const severity = tiered(newCm, limit('newSnow', ['mountaineering']));
    bump('newSnow', nearness(newCm, limit('newSnow', ['mountaineering'])));
    if (severity !== 'good') factors.push({ kind: 'newSnow', severity, cm: newCm, need: 'alpine' });
  }
  if (foot && need) {
    // Wet ground freezing: verglas on trails, roots and rock.
    const wet = goal.precipitation >= 1 || (previous?.precipitation ?? 0) >= 2;
    if (goal.tempMin <= 0 && wet) {
      factors.push({ kind: 'ice', severity: 'caution', tempMin: goal.tempMin });
      bump('ice', 1);
    }
  }
  if (has(tour, 'mountain-biking')) {
    // Soaked trails: the day before, and the three days before.
    const dayBefore = previous?.precipitation ?? 0;
    const threeDays = before.slice(0, 3).reduce((sum, d) => sum + d.precipitation, 0);
    const oneLimit = limit('rainDayBefore', ['mountain-biking']);
    const threeLimit = limit('rainThreeDays', ['mountain-biking']);
    const one = tiered(dayBefore, oneLimit);
    const three = before.length >= 3 ? tiered(threeDays, threeLimit) : 'good';
    bump(
      'wetBefore',
      Math.max(
        nearness(dayBefore, oneLimit),
        before.length >= 3 ? nearness(threeDays, threeLimit) : 0,
      ),
    );
    if (SEVERITY_RANK[three] > SEVERITY_RANK[one])
      factors.push({ kind: 'wetBefore', severity: three, mm: threeDays, days: 3 });
    else if (one !== 'good')
      factors.push({ kind: 'wetBefore', severity: one, mm: dayBefore, days: 1 });
  }
  if (foot) {
    // Heat at the warmest of the start (a valley), the goal and a ride's end (owner, 2026-12-17).
    const hot = (['start', 'end'] as const).reduce<{ t: number; at: PlaceRole }>(
      (warmest, at) => {
        const w = input[at];
        return w && w.tempMax > warmest.t ? { t: w.tempMax, at } : warmest;
      },
      { t: goal.tempMax, at: 'goal' },
    );
    const severity = tiered(hot.t, limit('heat', otherTypes));
    bump('warmth', nearness(hot.t, limit('heat', otherTypes), 'temperature'));
    if (severity !== 'good') factors.push({ kind: 'heat', severity, tempMax: hot.t, at: hot.at });
  }
  if (
    (climbing || alpine) &&
    goal.freezingLevel != null &&
    tour.elevation != null &&
    goal.freezingLevel > tour.elevation
  ) {
    factors.push({ kind: 'freezingAbove', severity: 'caution', level: goal.freezingLevel });
    bump('freezingAbove', 1);
  }

  const deepest = Math.max(0, ...snowAt.map((s) => s.weather.snowDepth ?? 0), goal.snowDepth ?? 0);
  if (inAvalancheTerrain(tour, deepest)) {
    const danger = avalancheFactor(bulletin, region, goal.day, limit('avalanche'));
    factors.push(danger);
    bump(
      'avalanche',
      danger.kind === 'avalanche'
        ? nearness(danger.rating.level, limit('avalanche'))
        : bySeverity(danger.severity),
    );
  }
  // An undated tour's seasons say when it is meant for; a dated one's only follow its date.
  const seasons = tour.seasons ?? [];
  const season = seasonsForDates(new Date(`${goal.day}T00:00:00Z`), null)[0];
  if (!tour.plannedDate && seasons.length > 0 && season && !seasons.includes(season))
    factors.push({ kind: 'season', severity: 'bad', seasons });

  const worst = Math.max(...factors.map((f) => SEVERITY_RANK[f.severity]));
  const verdict = VERDICTS[worst]!;
  return {
    day: goal.day,
    verdict,
    score: dayScore(verdict, near, tour.tourTypes),
    factors,
    ...(goal.model && { model: goal.model }),
  };
}

/** The factor that weighs most: the first of the worst severity (what a list row says). */
export function leadingFactor(assessment: DayAssessment): Factor {
  return assessment.factors.reduce((lead, f) =>
    SEVERITY_RANK[f.severity] > SEVERITY_RANK[lead.severity] ? f : lead,
  );
}

export const verdictRank = (verdict: Verdict) => VERDICTS.indexOf(verdict);

/** Every day a tour spans, capped at a month. */
function spanDays(tour: Tour): string[] {
  if (!tour.plannedDate) return [];
  const first = dayKey(tour.plannedDate);
  const last = tour.endDate && tour.endDate > tour.plannedDate ? dayKey(tour.endDate) : first;
  const days = [first];
  while (days.length < 31 && days[days.length - 1]! < last)
    days.push(addDays(days[days.length - 1]!, 1));
  return days;
}

/**
 * Every forecast day from `today` for a tour, wherever its date lies: a saved tour is a candidate on
 * any day. A bulletin whose day has passed is last season's (or yesterday's): none at all.
 */
export function tourConditions(
  tour: Tour,
  forecasts: Partial<Record<PlaceRole, Forecast>>,
  bulletin: Bulletin | null,
  region: string | null,
  today: string,
  overrides?: LimitOverrides | null,
): TourConditions {
  if (tour.completed) return { kind: 'none' };
  const goal = forecasts.goal;
  if (!goal || forecastPlaces(tour).some((p) => !forecasts[p.role])) return { kind: 'pending' };
  const current = bulletin && (bulletin.day >= today ? bulletin : { ...bulletin, regions: {} });
  const dayOf = (role: PlaceRole, day: string) => forecasts[role]?.days.find((d) => d.day === day);
  const days: DayAssessment[] = [];
  goal.days.forEach((weather, i) => {
    if (weather.day < today) return;
    const input: DayInput = {
      goal: weather,
      before: goal.days.slice(Math.max(0, i - PAST_DAYS), i).reverse(),
      start: dayOf('start', weather.day),
      end: dayOf('end', weather.day),
    };
    days.push(assessDay(tour, input, current, region, overrides));
  });
  if (days.length === 0) return { kind: 'pending' };
  const span = spanDays(tour);
  const last = days[days.length - 1]!.day;
  return {
    kind: 'ready',
    days,
    planned: span.filter((d) => days.some((a) => a.day === d)),
    plannedLater: span.length > 0 && span[0]! > last ? span[0]! : null,
  };
}

/** How many tours a day's recommendations list at most (owner, 2026-12-18). */
export const TOP_RECOMMENDATIONS = 5;

export type Recommendation = {
  tour: Tour;
  assessment: DayAssessment;
  /** SLF area (`CH-423`), or null outside every region. */
  area: string | null;
};

/** The avalanche level a day carries from moderate up (low is no concern): among equally suited tours, the lower first. */
const dangerOf = (a: DayAssessment) =>
  a.factors.reduce(
    (level, f) =>
      f.kind === 'avalanche' && f.rating.level >= 2 ? Math.max(level, f.rating.level) : level,
    0,
  );

/**
 * The tours worth a closer look on `day` (owner, 2026-12-18): good ones, then mixed ones, best
 * suited first (the higher score, O-21; then the lower avalanche danger, then by name), at most
 * `limit`. Poor tours are never recommended;
 * every tour keeps its status in My Tours. Empty when nothing suits the day.
 */
export function recommendedOnDay(
  entries: readonly { tour: Tour; conditions: TourConditions; area: string | null }[],
  day: string,
  limit = TOP_RECOMMENDATIONS,
): Recommendation[] {
  const rows: Recommendation[] = [];
  for (const { tour, conditions, area } of entries) {
    if (conditions.kind !== 'ready') continue;
    const assessment = conditions.days.find((d) => d.day === day);
    if (assessment && assessment.verdict !== 'poor') rows.push({ tour, assessment, area });
  }
  return rows
    .sort(
      (a, b) =>
        verdictRank(a.assessment.verdict) - verdictRank(b.assessment.verdict) ||
        b.assessment.score - a.assessment.score ||
        dangerOf(a.assessment) - dangerOf(b.assessment) ||
        (a.tour.name ?? '').localeCompare(b.tour.name ?? ''),
    )
    .slice(0, limit);
}

/** The day a tour's status in My Tours is for: its planned day in the forecast, else today. */
export function statusDay(conditions: TourConditions): DayAssessment | null {
  if (conditions.kind !== 'ready') return null;
  return conditions.days.find((d) => d.day === conditions.planned[0]) ?? conditions.days[0] ?? null;
}
