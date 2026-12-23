import type { TFunction } from 'i18next';

import type { IconName } from '@/core/adaptive/icons';
import type { Formatter } from '@/core/i18n/format';
import { TOUR_TYPE_I18N_KEYS } from '@/features/tours/data/models/tour-type';
import type { Tour } from '@/features/tours/domain/entities/tour';

import {
  addDays,
  type DangerLevel,
  type DayAssessment,
  type Factor,
  type PlaceRole,
  type Recommendation,
  type Severity,
  type Verdict,
} from '../domain/conditions';
import type { SnowSource } from '../domain/snow';

/** What the native and the web pages say about a factor: one line, and a second when it helps. */
export type FactorLine = {
  key: string;
  icon: IconName;
  title: string;
  detail?: string;
  /** Where its data comes from, in small print (owner, 2026-12-21). */
  source: string;
  severity: Severity;
  /** The danger level as SLF shows it: a coloured box with the level, its core zone in full. */
  danger?: {
    level: DangerLevel;
    /** "3−". */
    text: string;
    /** "Considerable". */
    label: string;
    /** Where it applies, in SLF's words: read at a glance. */
    coreZones: string[];
    /** Region, problems, and the bulletin's day when carried over: the small print. */
    small: string;
  };
};

type Fmt = Pick<Formatter, 'formatDate' | 'formatNumber' | 'formatElevation'>;

const SKY: { codes: number[]; key: string; light?: string; icon: IconName }[] = [
  { codes: [0, 1], key: 'clear', icon: 'wb_sunny' },
  { codes: [2], key: 'partlyCloudy', icon: 'partly_cloudy_day' },
  { codes: [3], key: 'overcast', icon: 'cloud' },
  { codes: [45, 48], key: 'fog', icon: 'foggy' },
  { codes: [51, 53, 55, 56, 57], key: 'drizzle', light: 'lightRain', icon: 'rainy' },
  { codes: [61, 63, 65, 66, 67, 80, 81, 82], key: 'rain', light: 'lightRain', icon: 'rainy' },
  { codes: [71, 73, 75, 77, 85, 86], key: 'snow', light: 'lightSnow', icon: 'weather_snowy' },
  { codes: [95, 96, 99], key: 'thunderstorm', icon: 'thunderstorm' },
];

const PROBLEMS = new Set([
  'new_snow',
  'wind_slab',
  'persistent_weak_layers',
  'wet_snow',
  'gliding_snow',
  'cornices',
  'no_distinct_avalanche_problem',
  'favourable_situation',
]);

const SUBDIVISION = { minus: '−', neutral: '=', plus: '+' } as const;
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

/** The sky's words: rain or snow with hardly any of it reads "light", none at all "overcast". */
function skyOf(code: number, mm: number, tempMin: number) {
  const sky = SKY.find((s) => s.codes.includes(code)) ?? SKY[2]!;
  if (!sky.light) return { key: sky.key, icon: sky.icon };
  if (mm < 0.1) return { key: 'overcast', icon: 'cloud' as IconName };
  // Rain on a day that dips below freezing may well come as snow.
  const rain = sky.light === 'lightRain' && tempMin < 0;
  const key = mm < 1 ? (rain ? 'lightMixed' : sky.light) : rain ? 'mixed' : sky.key;
  return { key, icon: sky.icon };
}

const dateOf = (day: string) => new Date(`${day}T12:00:00`);

/** A forecast day as the rows name it: "Fri 18 Dec". Local noon, so no time zone moves it. */
export const formatDay = (fmt: Fmt, day: string) =>
  fmt.formatDate(dateOf(day), { weekday: 'short', day: 'numeric', month: 'short' });

/** "Today, Thu 17 Dec", "Tomorrow, Fri 18 Dec", else the day: the overview and the day view. */
export function dayLabel(t: TFunction, fmt: Fmt, day: string, today: string): string {
  const date = formatDay(fmt, day);
  if (day === today) return t('conditions.todayOn', { date });
  if (day === addDays(today, 1)) return t('conditions.tomorrowOn', { date });
  return date;
}

/** The day picker's short form, word first on every chip: "Today 17", "Tomorrow 18", "Sat 19". */
export function dayChip(t: TFunction, fmt: Fmt, day: string, today: string): string {
  const name =
    day === today
      ? t('conditions.today')
      : day === addDays(today, 1)
        ? t('conditions.tomorrow')
        : fmt.formatDate(dateOf(day), { weekday: 'short' });
  return t('conditions.dayChip', {
    day: name,
    date: fmt.formatDate(dateOf(day), { day: 'numeric' }),
  });
}

/**
 * The local forecast's link, its place named as MeteoSwiss does: "Lokalprognose für Lütschental
 * (712 m)" (owner, 2026-12-18, O-10); MeteoSwiss's weather page while the place is unknown.
 */
export function localForecastTitle(
  t: TFunction,
  fmt: Fmt,
  locality: { name: string; height: number | null } | null,
): string {
  if (!locality) return unbroken(t('conditions.links.meteoSwiss'));
  const place =
    locality.height != null
      ? `${locality.name} (${fmt.formatElevation(locality.height)})`
      : locality.name;
  return unbroken(t('conditions.links.meteoSwissAt', { place }));
}

/** An area's name ("Simplon"); a tour outside every SLF region stands for itself. */
export function areaName(t: TFunction, area: string | null, tour?: Tour): string {
  if (area)
    return t(`conditions.areas.${area}` as 'conditions.areas.CH-423', { defaultValue: area });
  return tour?.name ?? t('tours.infoSheet.unnamedTour');
}

/** The activities of some tours, each once ("Ski tour, Hiking"): what an area is good for. */
export function activityNames(t: TFunction, tours: readonly Tour[]): string {
  const types = [...new Set(tours.flatMap((tour) => tour.tourTypes.slice(0, 1)))];
  return types
    .map((type) => t(`tours.type.${TOUR_TYPE_I18N_KEYS[type]}` as 'tours.type.hiking'))
    .join(', ');
}

// `|| 0`: a value rounded to -0 reads 0, never "-0".
const whole = (fmt: Fmt, value: number) => fmt.formatNumber(Math.round(value) || 0);
const tenths = (fmt: Fmt, value: number) =>
  fmt.formatNumber(Math.round(value * 10) / 10 || 0, {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  });

const levelText = (t: TFunction, f: Extract<Factor, { kind: 'avalanche' }>) =>
  t('conditions.avalanche.title', {
    level: `${f.rating.level}${f.rating.subdivision ? SUBDIVISION[f.rating.subdivision] : ''}`,
    label: t(`conditions.avalanche.level.${f.rating.level}` as 'conditions.avalanche.level.1'),
  });

const placeText = (t: TFunction, fmt: Fmt, at: PlaceRole | 'startEnd', elevation: number | null) =>
  elevation != null
    ? t(`conditions.at.${at}Height` as 'conditions.at.startHeight', {
        height: fmt.formatElevation(elevation),
      })
    : t(`conditions.at.${at}` as 'conditions.at.start');

const step = (severity: Severity) => (severity === 'bad' ? 'Bad' : 'Caution');

/** The air's words, with the place when it was judged elsewhere than the goal (O-19). */
const atPlace = (
  t: TFunction,
  fmt: Fmt,
  what: string,
  f: { at?: PlaceRole; elevation?: number | null },
) =>
  f.at
    ? t('conditions.atPlace', { what, where: placeText(t, fmt, f.at, f.elevation ?? null) })
    : what;

/** The providers a source note names, longest first ("MeteoSwiss" before "SLF"). */
const PROVIDERS = /AlpineMeteo|Open-Meteo|MeteoSchweiz|MeteoSwiss|ICON-CH|SLF/g;

/**
 * Text whose provider names never break across lines, for every note, line, link and help
 * paragraph that names one: iOS hyphenated German notes ("Alpi-" / "neMeteo") and broke a name at
 * its own hyphen ("Open-" / "Meteo") (F-G4-brand-hyphenated, rounds 2 to 4 of the follow-up). Word
 * joiners between a name's characters leave no place to break; they are invisible and read as the
 * name.
 */
export const unbroken = (note: string) =>
  note.replace(PROVIDERS, (name) => [...name].join('\u2060'));

/** A map class in words: "50–80 cm", "200 cm or more", "under 5 cm". */
function rangeText(t: TFunction, source: Extract<SnowSource, { kind: 'map' }>) {
  if (source.high == null) return t('conditions.source.rangeFrom', { low: source.low });
  if (source.low === 0) return t('conditions.source.rangeUnder', { high: source.high });
  return t('conditions.source.range', { low: source.low, high: source.high });
}

/** Where a factor's numbers come from, for its small print. */
function sourceNote(
  f: Factor,
  t: TFunction,
  fmt: Fmt,
  at: Pick<DayAssessment, 'day' | 'model'> | undefined,
): string {
  switch (f.kind) {
    case 'avalanche':
    case 'avalancheNone':
    case 'avalancheUnavailable':
      return t('conditions.source.slfBulletin');
    case 'season':
    case 'noActivity':
      return t('conditions.source.tour');
    case 'snowCover': {
      const source = f.source;
      if (!source) return t('conditions.source.snowModel');
      const later = !!at && at.day !== source.day;
      const day = formatDay(fmt, source.day);
      if (source.kind === 'map')
        return t(later ? 'conditions.source.slfMapLater' : 'conditions.source.slfMap', {
          day,
          range: rangeText(t, source),
        });
      return t(later ? 'conditions.source.stationLater' : 'conditions.source.station', {
        provider: source.provider,
        name: source.name,
        height: fmt.formatElevation(source.elevation),
        distance: t('conditions.source.km', {
          km: fmt.formatNumber(source.km, { maximumFractionDigits: 1 }),
        }),
        day,
      });
    }
    default:
      return t(at?.model === 'other' ? 'conditions.source.models' : 'conditions.source.meteoSwiss');
  }
}

/**
 * The factors of a day, worded, in the engine's order, each with its source; `at` the day they are
 * for (a snow depth carried on from a reading says so).
 */
export function factorLines(
  factors: readonly Factor[],
  t: TFunction,
  fmt: Fmt,
  at?: Pick<DayAssessment, 'day' | 'model'>,
): FactorLine[] {
  return factors.map((f) => ({
    ...lineOf(f, t, fmt),
    source: unbroken(sourceNote(f, t, fmt, at)),
  }));
}

function lineOf(f: Factor, t: TFunction, fmt: Fmt): Omit<FactorLine, 'source'> {
  // A flight's or ride's precipitation and gusts come once per place (O-19).
  const base = { key: 'at' in f && f.at ? `${f.kind}-${f.at}` : f.kind, severity: f.severity };
  switch (f.kind) {
    case 'sky': {
      const sky = skyOf(f.code, f.mm, f.tempMin);
      return {
        ...base,
        icon: sky.icon,
        title: atPlace(
          t,
          fmt,
          t('conditions.sky.title', {
            sky: t(`conditions.sky.${sky.key}` as 'conditions.sky.clear'),
            min: whole(fmt, f.tempMin),
            max: whole(fmt, f.tempMax),
          }),
          f,
        ),
        // The hint for a no-go or caution sky, and the freezing level always (AC-17).
        detail:
          [
            f.severity === 'bad' || f.severity === 'caution'
              ? t(`conditions.sky.${sky.key}${step(f.severity)}` as 'conditions.sky.fogBad', {
                  defaultValue: '',
                })
              : null,
            f.freezingLevel != null
              ? t('conditions.sky.freezingLevel', {
                  height: fmt.formatElevation(Math.round(f.freezingLevel / 50) * 50),
                })
              : null,
          ]
            .filter(Boolean)
            .join('\n') || undefined,
      };
    }
    case 'precipitation':
      return {
        ...base,
        icon: f.snowCm >= 1 ? 'weather_snowy' : 'rainy',
        title: atPlace(
          t,
          fmt,
          f.mm < 0.1
            ? t('conditions.precipitation.none')
            : f.mm < 1
              ? t('conditions.precipitation.trace', { mm: tenths(fmt, f.mm) })
              : f.snowCm >= 1
                ? t('conditions.precipitation.withSnow', {
                    mm: tenths(fmt, f.mm),
                    cm: whole(fmt, f.snowCm),
                  })
                : t('conditions.precipitation.amount', { mm: tenths(fmt, f.mm) }),
          f,
        ),
        // A flight's note speaks of flying (round 18, F-G4-precip-text-walking-words).
        detail:
          f.severity === 'bad'
            ? t(f.flying ? 'conditions.precipitation.flyingBad' : 'conditions.precipitation.heavy')
            : f.severity === 'caution'
              ? t(
                  f.flying
                    ? 'conditions.precipitation.flyingCaution'
                    : f.cold
                      ? 'conditions.precipitation.cold'
                      : f.snowy
                        ? 'conditions.precipitation.snowing'
                        : 'conditions.precipitation.some',
                )
              : undefined,
      };
    case 'wind': {
      const from =
        f.direction != null
          ? t(
              `conditions.compass.${COMPASS[Math.round(f.direction / 45) % 8]}` as 'conditions.compass.N',
            )
          : null;
      return {
        ...base,
        icon: 'air',
        title: atPlace(
          t,
          fmt,
          f.mean != null && from
            ? t('conditions.wind.withMean', {
                mean: whole(fmt, f.mean),
                from,
                speed: whole(fmt, f.gusts),
              })
            : t('conditions.wind.title', { speed: whole(fmt, f.gusts) }),
          f,
        ),
        detail:
          f.severity === 'good'
            ? undefined
            : t(`conditions.wind.${f.for}${step(f.severity)}` as 'conditions.wind.walkingBad'),
      };
    }
    case 'snowCover': {
      const where = placeText(t, fmt, f.alsoEnd ? 'startEnd' : f.at, f.elevation);
      return {
        ...base,
        key: `snowCover-${f.at}`,
        icon: 'ac_unit',
        title:
          f.cm < 1
            ? t('conditions.snowCover.none', { where })
            : t('conditions.snowCover.title', { cm: whole(fmt, f.cm), where }),
        detail:
          f.need && f.severity !== 'good' && f.severity !== 'info'
            ? t(
                `conditions.snowCover.${f.need}${step(f.severity)}` as 'conditions.snowCover.snowBad',
              )
            : undefined,
      };
    }
    case 'thaw':
      return {
        ...base,
        icon: 'thermostat',
        title: t('conditions.thaw.title', {
          temp: whole(fmt, f.tempMax),
          where: t(`conditions.at.${f.at}` as 'conditions.at.start'),
        }),
        detail: t('conditions.thaw.detail'),
      };
    case 'freshSnow':
      return {
        ...base,
        icon: 'weather_snowy',
        title: t('conditions.freshSnow.title', { cm: whole(fmt, f.cm) }),
        detail: t(
          f.severity === 'bad'
            ? 'conditions.freshSnow.bad'
            : f.severity === 'caution'
              ? 'conditions.freshSnow.caution'
              : 'conditions.freshSnow.detail',
        ),
      };
    case 'snowWind':
      return {
        ...base,
        icon: 'air',
        title: t('conditions.snowWind.title', {
          cm: whole(fmt, f.cm),
          speed: whole(fmt, f.gusts),
        }),
        detail: t('conditions.snowWind.detail'),
      };
    case 'newSnow':
      return {
        ...base,
        icon: 'weather_snowy',
        title: t('conditions.newSnow.title', { cm: whole(fmt, f.cm) }),
        detail: t(`conditions.newSnow.${f.need ?? 'trail'}` as 'conditions.newSnow.trail'),
      };
    case 'ice':
      return {
        ...base,
        icon: 'ac_unit',
        title: t('conditions.ice.title', { temp: whole(fmt, f.tempMin) }),
        detail: t('conditions.ice.detail'),
      };
    case 'wetBefore':
      return {
        ...base,
        icon: 'rainy',
        title: t(f.days === 1 ? 'conditions.wetBefore.title' : 'conditions.wetBefore.threeDays', {
          mm: whole(fmt, f.mm),
        }),
        detail: t('conditions.wetBefore.detail'),
      };
    case 'heat':
      return {
        ...base,
        icon: 'thermostat',
        title: t('conditions.heat.title', {
          temp: whole(fmt, f.tempMax),
          where: t(`conditions.at.${f.at}` as 'conditions.at.start'),
        }),
        detail: t('conditions.heat.detail'),
      };
    case 'freezingAbove':
      return {
        ...base,
        icon: 'thermostat',
        title: t('conditions.freezingAbove.title', {
          height: fmt.formatElevation(Math.round(f.level / 50) * 50),
        }),
        detail: t('conditions.freezingAbove.detail'),
      };
    case 'avalanche': {
      const { level, subdivision, problems, coreZones } = f.rating;
      const problemNames = problems
        .filter((p) => PROBLEMS.has(p))
        .map((p) =>
          t(`conditions.avalanche.problem.${p}` as 'conditions.avalanche.problem.new_snow'),
        );
      const small = [
        f.from ? t('conditions.avalanche.carried', { day: formatDay(fmt, f.from) }) : null,
        t('conditions.avalanche.region', { region: f.region }),
        problemNames.length ? problemNames.join(' · ') : null,
      ]
        .filter(Boolean)
        .join('\n');
      return {
        ...base,
        icon: 'warning',
        title: levelText(t, f),
        detail: [small, ...coreZones].join('\n'),
        danger: {
          level,
          text: `${level}${subdivision ? SUBDIVISION[subdivision] : ''}`,
          label: t(
            `conditions.avalanche.levelTitle.${level}` as 'conditions.avalanche.levelTitle.1',
          ),
          coreZones,
          small,
        },
      };
    }
    case 'avalancheNone':
      return {
        ...base,
        icon: 'info',
        title: t('conditions.avalanche.none'),
        detail: f.region
          ? t('conditions.avalanche.noneRegion', { region: f.region })
          : t('conditions.avalanche.outside'),
      };
    case 'avalancheUnavailable':
      return {
        ...base,
        icon: 'cloud_off',
        title: t('conditions.avalanche.unavailable'),
        detail: t('conditions.avalanche.unavailableDetail'),
      };
    case 'season':
      return {
        ...base,
        icon: 'event_available',
        title: t('conditions.season.title', {
          seasons: f.seasons.map((s) => t(`tours.season.${s}`)).join(', '),
        }),
        detail: t('conditions.season.detail'),
      };
    case 'noActivity':
      return {
        ...base,
        icon: 'hiking',
        title: t('conditions.noActivity.title'),
        detail: t('conditions.noActivity.detail'),
      };
  }
}

/**
 * Why, in one line: the sky, the avalanche danger where it applies, and the worst other factor
 * ("Sunny · Avalanche danger 2−, moderate · Snow depth at the start 12 cm").
 */
export function reasonLine(assessment: DayAssessment, t: TFunction, fmt: Fmt): string {
  const lines = factorLines(assessment.factors, t, fmt);
  const sky = assessment.factors.find(
    (f): f is Extract<Factor, { kind: 'sky' }> => f.kind === 'sky',
  );
  const avalanche = assessment.factors.find(
    (f): f is Extract<Factor, { kind: 'avalanche' }> => f.kind === 'avalanche',
  );
  const rank = { bad: 2, caution: 1, info: 0, good: 0 } as const;
  const worst = lines
    // By kind: a flight's sky line is keyed with its place (`sky-end`).
    .filter((l) => !['sky', 'avalanche'].includes(l.key.split('-')[0]!) && rank[l.severity] > 0)
    .sort((a, b) => rank[b.severity] - rank[a.severity])[0];
  return [
    sky
      ? atPlace(
          t,
          fmt,
          t(`conditions.sky.${skyOf(sky.code, sky.mm, sky.tempMin).key}` as 'conditions.sky.clear'),
          sky,
        )
      : null,
    avalanche ? levelText(t, avalanche) : null,
    worst?.title,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * The overview's row for a day, short enough for large text (owner, 2026-12-18): "Today:
 * Simplon" and one line "Good for 2 tours: Ski tour · Sunny", from the day's recommendations (the
 * best tour's area, and how many of them lie there). None: conditions don't suit the day.
 */
export function overviewRow(
  t: TFunction,
  fmt: Fmt,
  recommendations: readonly Recommendation[],
  day: string,
  today: string,
): { verdict: Verdict; title: string; subtitle: string } {
  const when =
    day === today
      ? t('conditions.today')
      : day === addDays(today, 1)
        ? t('conditions.tomorrow')
        : formatDay(fmt, day);
  const [top] = recommendations;
  if (!top)
    return {
      verdict: 'poor',
      title: t('conditions.overview.noneOn', { day: when }),
      subtitle: t('conditions.overview.notSuited'),
    };
  const there = recommendations.filter((r) =>
    top.area ? r.area === top.area : r.tour.id === top.tour.id,
  );
  const sky = top.assessment.factors.find(
    (f): f is Extract<Factor, { kind: 'sky' }> => f.kind === 'sky',
  );
  return {
    verdict: top.assessment.verdict,
    title: t('conditions.overview.go', { day: when, areas: areaName(t, top.area, top.tour) }),
    subtitle: [
      t('conditions.overview.line', {
        count: there.length,
        verdict: t(`conditions.verdictShort.${top.assessment.verdict}`),
        activities: activityNames(
          t,
          there.map((r) => r.tour),
        ),
      }),
      sky
        ? t(`conditions.sky.${skyOf(sky.code, sky.mm, sky.tempMin).key}` as 'conditions.sky.clear')
        : null,
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

/** Where the numbers come from and how old they are: under every verdict. */
export function sourcesText(
  t: TFunction,
  fmt: Fmt,
  forecastAt: number | null,
  bulletin: { day: string } | null,
  stale = false,
): string {
  const time = forecastAt
    ? fmt.formatDate(forecastAt, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
    : null;
  return unbroken(
    [
      time
        ? t(stale ? 'conditions.sources.weatherStale' : 'conditions.sources.weather', { time })
        : null,
      bulletin ? t('conditions.sources.avalanche', { day: formatDay(fmt, bulletin.day) }) : null,
    ]
      .filter(Boolean)
      .join('\n'),
  );
}

/**
 * Which reports a tour links: the SLF ones only where snow and avalanches concern it; the bulletin
 * names the region to look at (SLF has no link to a single region).
 */
export function reportsFor(tour: Tour, factors: readonly Factor[]) {
  const flyingOnly = tour.tourTypes.length > 0 && tour.tourTypes.every((t) => t === 'paragliding');
  const avalanche = factors.find(
    (f): f is Extract<Factor, { kind: 'avalanche' }> => f.kind === 'avalanche',
  );
  return {
    bulletin: factors.some((f) => f.kind.startsWith('avalanche')),
    region: avalanche?.region ?? null,
    snowMaps: !flyingOnly,
  };
}
