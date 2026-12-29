import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';

import { sessionUser } from '@/core/auth/session-user';
import i18n from '@/core/i18n';
import { createLogger } from '@/core/logging/logger';
import { getCached, putCached } from '@/core/offline/entity-cache';
import type { Tour } from '@/features/tours/domain/entities/tour';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';

import { fetchBulletin, type BulletinLanguage } from '../../data/bulletin-service';
import { fetchForecasts, pointKey, type ForecastPoint } from '../../data/forecast-service';
import { REGION_OUTLINES } from '../../data/regions';
import { fetchSnowMap, fetchSnowStations } from '../../data/snow-service';
import { anchorSnow, snowSourceAt, type SnowMap, type SnowStation } from '../../domain/snow';
import { useLimitOverrides } from '../use-limits';
import {
  areaOfRegion,
  forecastPlaces,
  localDayKey,
  regionAt,
  tourConditions,
  type Bulletin,
  type Forecast,
  type PlaceRole,
  type TourConditions,
} from '../../domain/conditions';

const log = createLogger('Conditions');

/** Data older than this is fetched again when the app opens (owner, 2026-12-17). */
export const STALE_MS = 6 * 60 * 60 * 1000;
/**
 * A retry shows "loading" at least this long: a refusal comes back at once (a rate limit), and the
 * tap seemed to do nothing (round 17, F-G8-retry-no-feedback).
 */
const RETRY_SHOWN_MS = 800;
/** SLF publishes at 08:00 and 17:00; used when a bulletin names no next update. */
const PUBLICATION_HOURS = [8, 17];

type Stored = {
  /** By `pointKey`, with when each was fetched. */
  forecasts: Record<string, { forecast: Forecast; at: number }>;
  bulletin: { bulletin: Bulletin; language: BulletinLanguage; at: number } | null;
};

/**
 * Today's snow on the ground (`domain/snow.ts`): SLF's map (null out of season, or when it failed)
 * and AlpineMeteo's stations as of `day`, the local day they were read. Kept apart from the
 * forecasts: the map is about 1 MB once parsed, written only when it comes.
 */
type Snow = { map: SnowMap | null; stations: SnowStation[] | null; day: string; at: number };

type ConditionsState = Stored & {
  snow: Snow | null;
  /** The day a tour was opened for from the day view: its detail opens on it (once). */
  focusDay: string | null;
  loading: boolean;
  /** When the last forecast load failed (offline, the service down); null when it succeeded. */
  forecastFailedAt: number | null;
  bulletinFailed: boolean;
  /** Restores the stored data and keeps it current while signed in (app open, tours changed). */
  start: () => void;
  /** Fetches what the user's open tours lack or what has gone stale; `force` fetches it all. */
  refresh: (force?: boolean) => Promise<void>;
  /** Fetches what `points` lack (a friend's tour opened); never refetches. */
  ensure: (points: ForecastPoint[]) => Promise<void>;
  clear: () => void;
};

const initial = {
  focusDay: null,
  forecasts: {},
  bulletin: null,
  snow: null,
  loading: false,
  forecastFailedAt: null,
  bulletinFailed: false,
};

// Places and the bulletin on their way: a second caller waits for nothing twice.
const inFlight = new Set<string>();
let generation = 0;
let stop: (() => void) | null = null;
// What the device kept, read back at start: nothing is fetched before it is in, or every place looks
// missing. The tours loading first refetched everything on each start (round 19,
// F-G8-refetch-on-every-open).
let restored: Promise<void> = Promise.resolve();

// 2: MeteoSwiss's model first (HE-8); a cache from before holds another model's snowpack. It ends in
// `:<uid>`, so sign-out clears it with the user's other snapshots.
// ponytail: the old `conditions:<uid>` entry stays until sign-out (a few kB).
const cacheKey = (uid: string) => `conditions-2:${uid}`;
const snowKey = (uid: string) => `conditions-snow:${uid}`;
/** A map not yet of today (it comes out around 07:00) is asked for again after this. */
const SNOW_RETRY_MS = 60 * 60 * 1000;

/** Whether today's snow should be read (again): never read, old, or the map still yesterday's. */
export function snowDue(snow: Snow | null, now: number): boolean {
  if (!snow) return true;
  if (now - snow.at > STALE_MS || snow.day !== localDayKey(new Date(now))) return true;
  return !!snow.map && snow.map.day !== snow.day && now - snow.at > SNOW_RETRY_MS;
}
const language = (): BulletinLanguage => (i18n.language.startsWith('de') ? 'de' : 'en');

/** Whether SLF has published since `at`: its own next update, else 08:00 or 17:00 local. */
export function bulletinDue(entry: { bulletin: Bulletin; at: number }, now: number): boolean {
  const next = entry.bulletin.nextUpdate ? Date.parse(entry.bulletin.nextUpdate) : NaN;
  if (Number.isFinite(next)) return now >= next;
  const day = new Date(entry.at);
  day.setHours(0, 0, 0, 0);
  for (let d = 0; d < 3; d++)
    for (const hour of PUBLICATION_HOURS) {
      const time = new Date(day);
      time.setDate(day.getDate() + d);
      time.setHours(hour);
      if (time.getTime() > entry.at && time.getTime() <= now) return true;
    }
  return false;
}

/** Every place the user's open tours need a forecast for. */
function ownPlaces(): ForecastPoint[] {
  return useToursStore
    .getState()
    .tours.filter((tour) => !tour.completed)
    .flatMap((tour) => forecastPlaces(tour));
}

/**
 * Forecasts and the avalanche bulletin for the user's tours (#88), kept on the device per user
 * (`conditions-2:<uid>`, gone at sign-out with the user's other snapshots). Fetched again when the app
 * opens and the data is older than 6 hours, the bulletin also once SLF has published a new one.
 */
export const useConditionsStore = create<ConditionsState>()((set, get) => {
  async function load(points: ForecastPoint[], needBulletin: boolean, needSnow = false) {
    const wanted = new Map<string, ForecastPoint>();
    for (const point of points) {
      const key = pointKey(point);
      if (!inFlight.has(key)) wanted.set(key, point);
    }
    const lang = language();
    const bulletinKey = `bulletin:${lang}`;
    const bulletinWanted = needBulletin && !inFlight.has(bulletinKey);
    const snowWanted = needSnow && !inFlight.has('snow');
    if (wanted.size === 0 && !bulletinWanted && !snowWanted) return;

    const run = generation;
    const keys = [
      ...wanted.keys(),
      ...(bulletinWanted ? [bulletinKey] : []),
      ...(snowWanted ? ['snow'] : []),
    ];
    keys.forEach((key) => inFlight.add(key));
    set({ loading: true });
    const today = localDayKey(new Date(Date.now()));
    const [forecasts, bulletin, map, stations] = await Promise.allSettled([
      wanted.size > 0 ? fetchForecasts([...wanted.values()]) : Promise.resolve([]),
      bulletinWanted ? fetchBulletin(lang) : Promise.resolve(null),
      snowWanted ? fetchSnowMap(today) : Promise.resolve(null),
      snowWanted ? fetchSnowStations() : Promise.resolve(null),
    ]);
    keys.forEach((key) => inFlight.delete(key));
    // Signed out meanwhile: the answer is for someone else's places.
    if (run !== generation) return;

    const at = Date.now();
    const patch: Partial<ConditionsState> = { loading: inFlight.size > 0 };
    if (forecasts.status === 'fulfilled') {
      const added = Object.fromEntries(
        [...wanted.keys()].map((key, i) => [key, { forecast: forecasts.value[i]!, at }]),
      );
      patch.forecasts = { ...get().forecasts, ...added };
      if (wanted.size > 0) patch.forecastFailedAt = null;
    } else {
      log.warn('Forecast unavailable', forecasts.reason);
      patch.forecastFailedAt = at;
    }
    if (bulletin.status === 'fulfilled') {
      if (bulletin.value) {
        patch.bulletin = { bulletin: bulletin.value, language: lang, at };
        patch.bulletinFailed = false;
      }
    } else {
      log.warn('Avalanche bulletin unavailable', bulletin.reason);
      patch.bulletinFailed = true;
    }
    if (snowWanted) {
      if (map.status === 'rejected') log.warn('SLF snow map unavailable', map.reason);
      if (stations.status === 'rejected') log.warn('Snow stations unavailable', stations.reason);
      // Either source alone still corrects the model; one that failed keeps what was read before
      // today, never another day's readings as today's.
      const before = get().snow?.day === today ? get().snow : null;
      if (map.status === 'fulfilled' || stations.status === 'fulfilled')
        patch.snow = {
          map: map.status === 'fulfilled' ? map.value : (before?.map ?? null),
          stations: stations.status === 'fulfilled' ? stations.value : (before?.stations ?? null),
          day: today,
          at,
        };
    }
    set(patch);
    const uid = sessionUser.getState().id;
    if (uid && patch.snow)
      await putCached<Snow>(snowKey(uid), patch.snow).catch((error) =>
        log.warn('Could not keep the snow readings', error),
      );
    if (uid && (forecasts.status === 'fulfilled' || bulletin.status === 'fulfilled')) {
      const { forecasts: stored, bulletin: storedBulletin } = get();
      await putCached<Stored>(cacheKey(uid), { forecasts: stored, bulletin: storedBulletin }).catch(
        (error) => log.warn('Could not keep conditions', error),
      );
    }
  }

  return {
    ...initial,

    start: () => {
      if (stop) return;
      const run = generation;
      const uid = sessionUser.getState().id;
      restored = (async () => {
        const [stored, snow] = uid
          ? await Promise.all([
              getCached<Stored>(cacheKey(uid)).catch(() => undefined),
              getCached<Snow>(snowKey(uid)).catch(() => undefined),
            ])
          : [undefined, undefined];
        if (stored && run === generation)
          set((s) => ({
            forecasts: { ...stored.forecasts, ...s.forecasts },
            bulletin: s.bulletin ?? stored.bulletin,
          }));
        if (snow && run === generation) set((s) => ({ snow: s.snow ?? snow }));
      })();
      void restored.then(() => (run === generation ? get().refresh() : undefined));
      const app = AppState.addEventListener('change', (state) => {
        if (state === 'active') void get().refresh();
      });
      // A new or moved tour fetches what it lacks; the rest waits for its 6 hours.
      const tours = useToursStore.subscribe((state, previous) => {
        if (state.tours !== previous.tours) void get().refresh();
      });
      // The bulletin in the new language at once: SLF's own words, the core zone in German under
      // an English app until the next refresh (round 1 of the follow-up, F-G4-bulletin-text-german-in-en).
      const onLanguage = () => void get().refresh();
      i18n.on('languageChanged', onLanguage);
      stop = () => {
        app.remove();
        tours();
        i18n.off('languageChanged', onLanguage);
      };
    },

    refresh: async (force = false) => {
      // Asked before a sign-out: nothing for the next user.
      const run = generation;
      await restored;
      if (run !== generation) return;
      const now = Date.now();
      const points = ownPlaces();
      const { forecasts, bulletin, snow } = get();
      const entries = points.map((p) => forecasts[pointKey(p)]);
      const old = entries.some((e) => e && now - e.at > STALE_MS);
      const due = force || old ? points : points.filter((_, i) => !entries[i]);
      const needBulletin =
        points.length > 0 &&
        (force ||
          !bulletin ||
          bulletin.language !== language() ||
          now - bulletin.at > STALE_MS ||
          bulletinDue(bulletin, now));
      await load(due, needBulletin, points.length > 0 && (force || snowDue(snow, now)));
    },

    ensure: async (points) => {
      const run = generation;
      await restored;
      if (run !== generation) return;
      const { forecasts, bulletin, snow } = get();
      const missing = points.filter((p) => !forecasts[pointKey(p)]);
      await load(
        missing,
        missing.length > 0 && (!bulletin || bulletin.language !== language()),
        missing.length > 0 && !snow,
      );
    },

    clear: () => {
      generation += 1;
      inFlight.clear();
      stop?.();
      stop = null;
      set(initial);
    },
  };
});

// The region of a goal, once per place: 149 outlines per lookup otherwise.
const regions = new Map<string, string | null>();
export function regionOf(tour: Tour): string | null {
  const key = `${tour.goal.lat},${tour.goal.lng}`;
  if (!regions.has(key)) regions.set(key, regionAt(tour.goal, REGION_OUTLINES));
  return regions.get(key)!;
}

// Today's snow source per place, for the snow read at `snowAt`: a place's lookup in the map's
// polygons runs once per reading.
const snowSources = new Map<string, ReturnType<typeof snowSourceAt>>();
let snowSourcesAt = -1;
function snowSourceOf(place: ForecastPoint, snow: Snow | null) {
  if (!snow) return null;
  if (snow.at !== snowSourcesAt) {
    snowSources.clear();
    snowSourcesAt = snow.at;
  }
  const key = pointKey(place);
  if (!snowSources.has(key)) {
    // The map covers Switzerland: outside SLF's regions, no class means no map, not no snow.
    const covered = regionAt(place, REGION_OUTLINES) != null;
    snowSources.set(
      key,
      snowSourceAt(
        place,
        { stations: snow.stations, stationsDay: snow.day, map: snow.map },
        covered,
      ),
    );
  }
  return snowSources.get(key)!;
}

/** The SLF area a tour lies in (`CH-423`), or null outside every region. */
export function areaOf(tour: Tour): string | null {
  const region = regionOf(tour);
  return region ? areaOfRegion(region) : null;
}

export type ConditionsView = {
  /** Per tour id. */
  conditions: Map<string, TourConditions>;
  /** `loading` while a forecast is on its way, `error` when the last one failed. */
  state: 'loading' | 'error' | 'ready';
  /** When the oldest forecast shown was fetched (ms); null before any. */
  forecastAt: number | null;
  /**
   * The data shown is older than 6 hours and could not be refreshed (offline, or the service
   * failed): say how old it is.
   */
  stale: boolean;
  bulletin: Bulletin | null;
  /** The bulletin could not be loaded (the verdicts then say so for avalanche terrain). */
  bulletinFailed: boolean;
  /** Loads the forecasts and the bulletin again, however fresh. */
  retry: () => Promise<void>;
};

/**
 * What the forecast block shows for places still missing a forecast. A failed forecast stays on
 * screen while a background reload runs (a save refetches): it turns to "loading" only for a retry,
 * which gives its own feedback, or when nothing has failed yet. Switching for each reload made
 * "Prognose nicht verfügbar" blink (round 2, F-G8-forecast-line-blinks-after-save).
 */
export function forecastViewState(
  missing: boolean,
  retrying: boolean,
  forecastFailed: boolean,
): 'loading' | 'error' | 'ready' {
  if (!missing) return 'ready';
  return forecastFailed && !retrying ? 'error' : 'loading';
}

/** The conditions of `tours` from the stored data; a tour of someone else fetches what it lacks. */
export function useTourConditions(tours: readonly Tour[]): ConditionsView {
  // The language picks the bulletin's (a change refetches it at the next refresh).
  useTranslation();
  const forecasts = useConditionsStore((s) => s.forecasts);
  const bulletinEntry = useConditionsStore((s) => s.bulletin);
  const forecastFailedAt = useConditionsStore((s) => s.forecastFailedAt);
  const forecastFailed = forecastFailedAt != null;
  const bulletinFailed = useConditionsStore((s) => s.bulletinFailed);
  const snow = useConditionsStore((s) => s.snow);
  // The user's own limits (Profile → Recommendations): a change judges every day again at once.
  const limits = useLimitOverrides();
  const today = localDayKey(new Date());
  const [retrying, setRetrying] = useState(false);

  const places = useMemo(
    () => tours.filter((tour) => !tour.completed).flatMap((tour) => forecastPlaces(tour)),
    [tours],
  );
  const placesKey = places.map(pointKey).join('|');
  useEffect(() => {
    if (places.length > 0) void useConditionsStore.getState().ensure(places);
    // `placesKey` stands for `places`: a new array of the same places loads nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placesKey]);

  return useMemo(() => {
    const bulletin = bulletinEntry?.bulletin ?? null;
    // Until the bulletin answers (or fails), a verdict would say "unavailable" for a moment.
    const settled = bulletin != null || bulletinFailed;
    const conditions = new Map<string, TourConditions>();
    let forecastAt: number | null = null;
    let missing = false;
    for (const tour of tours) {
      const byRole: Partial<Record<PlaceRole, Forecast>> = {};
      for (const place of forecastPlaces(tour)) {
        const entry = forecasts[pointKey(place)];
        if (!entry) continue;
        byRole[place.role] = anchorSnow(entry.forecast, snowSourceOf(place, snow));
        if (!tour.completed)
          forecastAt = forecastAt == null ? entry.at : Math.min(forecastAt, entry.at);
      }
      const result = settled
        ? tourConditions(tour, byRole, bulletin, regionOf(tour), today, limits)
        : tour.completed
          ? ({ kind: 'none' } as const)
          : ({ kind: 'pending' } as const);
      if (result.kind === 'pending') missing = true;
      conditions.set(tour.id, result);
    }
    return {
      conditions,
      state: forecastViewState(missing, retrying, forecastFailed),
      forecastAt,
      // The last load failed (offline) when the data was older than a refresh allows. A failed load
      // of other places (a friend's tour, a new one) leaves fresh data current (F-G8-stale-note).
      stale:
        forecastAt != null && forecastFailedAt != null && forecastFailedAt - forecastAt > STALE_MS,
      bulletin,
      bulletinFailed,
      retry: () => {
        setRetrying(true);
        return Promise.all([
          useConditionsStore
            .getState()
            .refresh(true)
            .then(() => useConditionsStore.getState().ensure(places)),
          new Promise((resolve) => setTimeout(resolve, RETRY_SHOWN_MS)),
        ]).then(
          () => setRetrying(false),
          () => setRetrying(false),
        );
      },
    };
  }, [
    tours,
    forecasts,
    bulletinEntry,
    retrying,
    forecastFailedAt,
    forecastFailed,
    bulletinFailed,
    today,
    places,
    limits,
    snow,
  ]);
}
