import {
  LngLatBounds,
  type Map as MapLibreMap,
  type MapMouseEvent,
  type MapTouchEvent,
  type PaddingOptions,
  type Point,
} from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';

import { connectivity } from '@/core/offline/online';
import { BaseButton } from '@/core/web/base-button.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { BaseIconButton } from '@/core/web/base-icon-button.web';
import { classes } from '@/core/web/classes';
import { SearchInput, type SearchInputHandle } from '@/core/web/search-input.web';
import { Transition } from '@/core/web/transition.web';
import { useElementSize } from '@/core/web/use-element-size.web';
import { useFormatter } from '@/core/web/use-formatter.web';
import { useIsDesktop, useMediaQuery } from '@/core/web/use-media-query.web';
import { currentPace } from '@/core/web/use-pace.web';
import { useReactive } from '@/core/web/use-reactive.web';
import { useSheetInset } from '@/core/web/use-sheet-inset.web';
import type { LocationResult } from '@/features/map/data/services/swisstopo-search-service';
import { TRAIL_OVERLAYS } from '@/features/map/data/trail-overlays';
import type { DrawnTrack } from '@/features/map/domain/drawn-track';
import type { LngLat } from '@/features/map/domain/entities/trail';
import {
  nextStep,
  ROUTE_STEPS,
  routeClimb,
  type PlannedPoint,
  type RoutePlan,
  type RoutePoints,
  type RouteStep,
} from '@/features/map/domain/route-plan';
import { snapNetworkFor } from '@/features/map/domain/snap-network';
import type { TourType } from '@/features/tours/data/models/tour-type';
import { getElevation } from '@/features/tours/data/services/swisstopo-elevation-service';
import { suggestTourName } from '@/features/tours/data/services/swisstopo-name-service';
import { useHistory } from '@/features/tours/presentation/use-history';
import { getTrackProfile } from '@/features/tours/data/services/swisstopo-profile-service';
import { isSameGoal } from '@/features/tours/domain/distance';
import { flownWhole, landsByAir, type TourLegs } from '@/features/tours/domain/legs';
import { tourMinutes, type RouteMetrics } from '@/features/tours/domain/route-metrics';
import { RouteNumbers } from '@/features/tours/presentation/web/route-numbers.web';

import { FLIGHT_SPEED, frameBounds, isBoundsVisible, TOUR_ZOOM } from './frame-tour.web';
import { LocationSearchResults } from './location-search-results.web';
import { useMapStore } from './map-store.web';
import './route-planner.global.css';
import styles from './route-planner.module.css';
import { EditActions } from './edit-actions.web';
import { FollowSwitch } from './follow-switch.web';
import { createTrackDrawLayer } from './track-draw-layer.web';
import {
  isGap,
  legEnd,
  legHandle,
  skiTilesTemplate,
  tapSnapM,
  useLegRouter,
} from './use-leg-router.web';
import { useLocationSearch } from './use-location-search.web';
import { profileMetrics } from './use-track-drawing.web';

const c = classes(styles);

/** A day's route opens framed this close at most: its hut and its pass, not the whole valley. */
const OPEN_ZOOM = 14;
const NO_MARGIN = { top: 0, right: 0, bottom: 0, left: 0 };
const STEP_ICONS: Record<RouteStep, string> = {
  start: 'trip_origin',
  goal: 'landscape',
  end: 'sports_score',
};

const coarse = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;
const at = (p: PlannedPoint): LngLat => [p.location.lng, p.location.lat];
const pairKey = (a: LngLat, b: LngLat) => `${a.join(',')}|${b.join(',')}`;

/** What a press takes hold of: a stop, a point between two of them (its index among the route's stops), or a leg's handle. */
type Grab =
  | { kind: 'stop'; step: RouteStep }
  | { kind: 'via'; index: number }
  | { kind: 'handle'; leg: number };

export interface RoutePlannerProps {
  map: MapLibreMap | null;
  /** The points to start from (read once): none for a new tour, a seeded start, or the form's. */
  initial: RoutePoints;
  /** The step to start on. */
  step: RouteStep;
  title: string;
  /** "Continue" into the form, or "Done" back to it. */
  doneLabel: string;
  /** A tap the page takes instead (a marked ski route): no point is set there. */
  routeHit?: (point: Point) => boolean;
  /** Another way to set the route, e.g. tapping a marked ski route. */
  hint?: string;
  /** The map area the page covers beside the planner (the form's drawer on desktop). */
  covered?: Partial<PaddingOptions>;
  /** The stage's drawing, its goal marked (read once): its way and its points between the stops stay. */
  track?: DrawnTrack | null;
  /** An uploaded track the stage keeps as it is: nothing to follow, its own numbers. */
  fixedLine?: LngLat[] | null;
  /** The stage's activities: what the legs follow, and how the time is reckoned. */
  tourTypes?: readonly TourType[];
  /** Their ways: the glider alone on the way down flies it straight. */
  legs?: TourLegs | null;
  /** The trip's days by label, this one at `day`: from two on, the panel switches between them. */
  days?: readonly string[];
  day?: number;
  /** The trip's last day: "+ Next day" plans the one after it. */
  canAddDay?: boolean;
  /** A form is behind the step: leaving goes back to it (an arrow), not out of the tour (a cross). */
  back?: boolean;
  /** The legs follow the ways (else straight lines); the page holds it across the trip's days. */
  follow?: boolean;
  onFollowChange?: (follow: boolean) => void;
  /** On a phone, the route options folded away (polish-web D10); the page holds it across the days too. */
  compact?: boolean;
  onCompactChange?: (compact: boolean) => void;
  onChange?: (points: RoutePoints) => void;
  /**
   * The plan once its points or the points between changed (a straight route's too; the legs
   * route anew): what a reload keeps (#40).
   */
  onPlan?: (plan: RoutePlan, active: RouteStep) => void;
  /** The line the map draws: along the ways, the uploaded track, or null for straight legs. */
  onLine?: (line: LngLat[] | null) => void;
  onDone: (plan: RoutePlan) => void;
  onNextDay: (plan: RoutePlan) => void;
  onSelectDay: (index: number, plan: RoutePlan) => void;
  onCancel: () => void;
}

/**
 * The route step of a tour's creation (map-first-tour-creation D1, D8–D10, D13–D14): start → goal →
 * end set in order by a tap on the map or a search result, each named and measured at once, any of
 * them dragged to move it. The legs between them follow the ways the map shows (or go straight, the
 * user's choice), and that line is the tour's track: a leg's middle handle pulls out a point between
 * the stops to shape it, as the track drawer's does, and a drawing it is handed keeps its own way and
 * its points. A tap selects a point between or a leg's handle, and the next map tap moves it there;
 * undo, redo, reverse and delete work as on iOS and Android. The numbers — distance, time, climb,
 * descent — come from the terrain under the line. A
 * trip's days switch right here, and "+ Next day" plans the one after. On a phone the trail layers
 * and the follow switch fold behind the options button, for more map (polish-web D10).
 *
 * Map handlers are bound once and reach the current props and state through `live` (Vue setup
 * semantics); derived values are functions of that state.
 */
/** The planning intro was shown in this browser (#91). */
const INTRO_SEEN = 'tb-plan-intro-seen';

export function RoutePlanner(props: RoutePlannerProps) {
  'use no memo';
  const { t, i18n } = useTranslation('web');
  // The app's own copy for what the app has and the PWA had not (polish-web).
  const { t: ta } = useTranslation();
  const tk = t as unknown as (key: string, params?: Record<string, unknown>) => string;
  const { formatElevation } = useFormatter();
  /** How a tour comes together (#91): open by itself until it was closed or a tour planned here. */
  const [introOpen, setIntroOpen] = useState(() => {
    if (props.back) return false;
    try {
      return !localStorage.getItem(INTRO_SEEN);
    } catch {
      // Storage blocked: the intro shows each time, which is the safer side.
      return true;
    }
  });
  /** Read, or a tour planned with it open: from now on it opens on request. */
  function introSeen() {
    try {
      localStorage.setItem(INTRO_SEEN, '1');
    } catch {
      // As above.
    }
  }
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const online = useStore(connectivity, (st) => st.online);
  const activeOverlays = useMapStore((st) => st.activeOverlays);
  const isDesktop = useIsDesktop();
  const follow = props.follow ?? true;
  const compact = props.compact ?? false;
  const network = snapNetworkFor(activeOverlays, props.tourTypes ?? []);
  const live = useRef({ props, network, isDesktop });
  live.current = { props, network, isDesktop };
  const map = props.map;

  const s = useReactive(() => ({
    points: { ...props.initial } as RoutePoints,
    active: props.step as RouteStep,
    /** × with points set and no form behind would lose them: it asks first, like the form's ×. */
    confirmingClose: false,
    /** A drawing's points between the stops: on the way up (start → goal) and down (goal → end). */
    vias: ((): { up: LngLat[]; down: LngLat[] } => {
      const track = props.track;
      if (track?.goal == null) return { up: [], down: [] };
      return {
        up: track.points.slice(1, track.goal),
        down: track.points.slice(track.goal + 1, -1),
      };
    })(),
    /** A point held under the finger: its legs wait until it is let go. */
    dragging: false,
    /** A point between selected by a tap (its index among the stops): the next map tap moves it there. */
    pickedVia: null as number | null,
    /** A leg's handle selected by a tap: the next map tap sends the leg through there. */
    pickedLeg: null as number | null,
    /** The legs as they ran before "Reverse direction", turned around: they win over the rest. */
    turned: new Map<string, LngLat[]>(),
    /** Bumped on every leg routed (the Map itself is not reactive). */
    routedVersion: 0,
    /** The map's zoom, for the handles: a leg too short on screen has none. */
    zoom: props.map?.getZoom() ?? 0,
    lineNumbers: null as {
      line: LngLat[];
      metrics: RouteMetrics;
      minutes: number | null;
    } | null,
    /** Leaving the step waits for the legs still loading: the track handed on is the one shown. */
    waiting: null as ((plan: RoutePlan) => void) | null,
  }));
  const setPoint = (step: RouteStep, point: PlannedPoint | null) =>
    (s.points = { ...s.points, [step]: point });

  // Undo and redo, as in the app's route step (polish-web D7): each change a user makes records the
  // plan it replaces, reversed legs included (a loop has legs both ways between the same points). A
  // selection by index may point elsewhere after, so it goes. A point restored while it was still
  // being named is looked up again.
  const history = useHistory(
    () => ({ points: { ...s.points }, vias: s.vias, active: s.active, turned: s.turned }),
    (snap) => {
      ROUTE_STEPS.forEach((step) => lookups.current[step]?.abort());
      lookups.current = {};
      s.points = snap.points;
      s.vias = snap.vias;
      s.active = snap.active;
      s.turned = snap.turned;
      s.pickedVia = null;
      s.pickedLeg = null;
      ROUTE_STEPS.forEach((step) => {
        const p = snap.points[step];
        if (p?.loading) place(step, p.location, p.name ?? undefined);
      });
    },
  );

  const [fixed] = useState(() => !!props.fixedLine?.length);
  /** "Save GPX track" off: the points alone, no line (an uploaded one goes too); on, the line. */
  const mode = (): 'follow' | 'straight' | 'fixed' =>
    !(live.current.props.follow ?? true) ? 'straight' : fixed ? 'fixed' : 'follow';

  function close() {
    if (!live.current.props.back && ROUTE_STEPS.some((kind) => s.points[kind]))
      s.confirmingClose = true;
    else live.current.props.onCancel();
  }

  // ── Lookups: a set point is named (unless a search named it) and measured at once ──
  const lookups = useRef<Partial<Record<RouteStep, AbortController>>>({});

  function place(step: RouteStep, location: { lng: number; lat: number }, name?: string) {
    lookups.current[step]?.abort();
    const own = new AbortController();
    lookups.current[step] = own;
    const point: PlannedPoint = { location, name: name ?? null, elevation: null, loading: true };
    setPoint(step, point);
    void Promise.all([
      name ?? suggestTourName(location, own.signal).catch(() => null),
      getElevation(location, own.signal).catch(() => null),
    ]).then(([found, height]) => {
      if (lookups.current[step] !== own) return;
      setPoint(step, { ...point, name: found ?? null, elevation: height, loading: false });
    });
  }

  /** A point just set moves the plan on to the next step still open. */
  function setAndAdvance(step: RouteStep, location: { lng: number; lat: number }, name?: string) {
    history.record();
    place(step, location, name);
    s.active = nextStep(s.points, step);
  }

  function clear(step: RouteStep) {
    history.record();
    lookups.current[step]?.abort();
    delete lookups.current[step];
    setPoint(step, null);
    // The points of a drawing on the way up (or down) go with the start (or end) they led from.
    if (step === 'start') s.vias = { ...s.vias, up: [] };
    else if (step === 'end') s.vias = { ...s.vias, down: [] };
  }

  function skip() {
    s.active = nextStep(s.points, s.active);
  }

  /** Back to the start, by default the way up: through its points between, its legs reversed (`legOf`). */
  function roundTrip() {
    const start = s.points.start;
    if (!start) return;
    history.record();
    lookups.current.end?.abort();
    setPoint('end', { ...start, location: { ...start.location } });
    s.vias = { ...s.vias, down: [...s.vias.up].reverse() };
  }
  /** The end is back at the start: its row says so with the drawer's "back to the start" mark. */
  const roundTripSet =
    !!s.points.start &&
    !!s.points.end &&
    isSameGoal(s.points.start.location, s.points.end.location, 1);

  // ── Search ──
  const searchInput = useRef<SearchInputHandle>(null);
  const panel = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // Past four days the pills scroll: the day being planned scrolls into sight.
  const dayStrip = useRef<HTMLElement>(null);
  function showActiveDay(behavior: ScrollBehavior = 'smooth') {
    const strip = dayStrip.current;
    const pill = strip?.querySelector<HTMLElement>('.day--active');
    strip?.scrollTo?.({
      left: pill ? pill.offsetLeft - (strip.clientWidth - pill.offsetWidth) / 2 : 0,
      behavior,
    });
  }
  const { height } = useElementSize(panel, { box: 'border-box' });
  // ── Intro ──
  const introTitle = useRef<HTMLParagraphElement>(null);
  /** When it was closed: the rows move up under the finger, so a double tap must not press them. */
  const introClosedAt = useRef(-Infinity);
  /** Its title in sight with a first line under it. */
  function introInSight() {
    const title = introTitle.current!.getBoundingClientRect();
    const view = body.current!.getBoundingClientRect();
    return title.top >= view.top && title.bottom + 24 <= view.bottom;
  }
  /** From its top edge, so no row above it is cut in half. */
  function showIntro() {
    if (!introInSight()) introTitle.current!.scrollIntoView({ block: 'start' });
  }
  function closeIntro() {
    introSeen();
    introClosedAt.current = performance.now();
    setIntroOpen(false);
  }
  function toggleIntro() {
    if (!introOpen) setIntroOpen(true);
    // Scrolled out of sight, it is asked for again, not closed unseen.
    else if (!introInSight()) showIntro();
    else closeIntro();
  }
  // Open, its beginning is in sight, in a short window too; closed, or a point set, the points are.
  const introWasOpen = useRef(false);
  useEffect(() => {
    if (introOpen) showIntro();
    else if (introWasOpen.current) body.current!.scrollTop = 0;
    introWasOpen.current = introOpen;
  }, [introOpen]);
  const stopsSet = ROUTE_STEPS.filter((step) => s.points[step]).length;
  const stopsBefore = useRef(stopsSet);
  useEffect(() => {
    if (introOpen && stopsSet > stopsBefore.current) body.current!.scrollTop = 0;
    stopsBefore.current = stopsSet;
  }, [introOpen, stopsSet]);
  const { state: search, take } = useLocationSearch({
    locale: () => i18n.language,
    role: () => s.active,
    origin: () => {
      const m = live.current.props.map;
      return m && { center: m.getCenter(), zoom: m.getZoom() };
    },
  });

  function choose(result: LocationResult | undefined) {
    if (!result) return;
    take(result);
    search.query = '';
    searchInput.current?.blur();
    setAndAdvance(s.active, { lng: result.lng, lat: result.lat }, result.name);
    frameRoute({ lng: result.lng, lat: result.lat }, result.zoom);
  }

  /**
   * After a search the route shows whole: every set point (and point between) framed beside the
   * panel and the search, not the result alone — a lone point flies in at the result's own zoom.
   */
  function frameRoute(spot: { lng: number; lat: number } | null, zoom: number, always = false) {
    const m = live.current.props.map;
    const set = [
      ...ROUTE_STEPS.flatMap((step) => (s.points[step] ? [s.points[step]!.location] : [])),
      ...[...s.vias.up, ...s.vias.down].map(([lng, lat]) => ({ lng, lat })),
    ];
    if (!m || set.length === 0) return;
    // Measured now: the search pill alone (not its open list), the panel as it stands.
    const desktop = live.current.isDesktop;
    const panelBox = panel.current?.getBoundingClientRect();
    const covered = {
      top: searchInput.current?.el()?.getBoundingClientRect().bottom ?? 0,
      bottom: desktop ? 0 : (panelBox?.height ?? 0),
      left: desktop ? (panelBox?.right ?? 0) : 0,
      right: live.current.props.covered?.right ?? 0,
    };
    const bounds = set.reduce((b, p) => b.extend([p.lng, p.lat]), new LngLatBounds());
    if (set.length > 1) {
      if (always || !isBoundsVisible(m, bounds, covered))
        frameBounds(m, bounds, covered, { maxZoom: Math.max(zoom, TOUR_ZOOM) });
      return;
    }
    const lone = spot ?? set[0]!;
    if (!spot && isBoundsVisible(m, bounds, covered)) return;
    // Centred in the area beside the panel by an offset: padding would stay set on the map and add
    // to every later framing's own (`frameBounds`), so it is cleared here.
    const offset: [number, number] = [
      (covered.left - covered.right) / 2,
      (covered.top - covered.bottom) / 2,
    ];
    const camera = {
      center: [lone.lng, lone.lat] as [number, number],
      zoom,
      offset,
      padding: NO_MARGIN,
      speed: FLIGHT_SPEED,
    };
    if (reducedMotionRef.current) m.jumpTo(camera);
    else m.flyTo(camera);
  }
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  // ── Legs along the ways (D8) ──
  const router = useLegRouter({
    network: () => live.current.network,
    skiTemplate: () => skiTilesTemplate(live.current.props.map),
    maxTiles: 64,
  });

  /**
   * The drawing's legs, kept as drawn while their two points stay; then each leg routed so far, per
   * network. A leg whose way the other way round is known goes back on it (a round trip's way back).
   */
  const [given] = useState(
    () =>
      new Map(
        // A kept step's leg still routing when it was kept is empty: it routes anew (#40).
        (props.track?.legs ?? []).flatMap((leg, i) =>
          leg.length ? [[pairKey(props.track!.points[i]!, props.track!.points[i + 1]!), leg]] : [],
        ),
      ),
  );
  const [routed] = useState(() => new Map<string, LngLat[]>());
  const setRouted = (key: string, leg: LngLat[]) => {
    routed.set(key, leg);
    s.routedVersion++;
  };
  const routedKey = (a: LngLat, b: LngLat) => `${live.current.network ?? 'ways'}|${pairKey(a, b)}`;
  const flownDown = () =>
    flownWhole({ tourTypes: live.current.props.tourTypes ?? [], legs: live.current.props.legs })
      .down;
  /** Leg `i`, a → b, as it runs: a flight from the goal on goes straight, never along a way (as on iOS). */
  const flown = (i: number) => flownDown() && i >= (route()?.goal ?? Infinity);
  function legOf(a: LngLat, b: LngLat, i: number): LngLat[] | null {
    if (a[0] === b[0] && a[1] === b[1]) return [a, b];
    if (flown(i)) return [a, b];
    const back = given.get(pairKey(b, a)) ?? routed.get(routedKey(b, a));
    return (
      s.turned.get(pairKey(a, b)) ??
      given.get(pairKey(a, b)) ??
      routed.get(routedKey(a, b)) ??
      (back ? [...back].reverse() : null)
    );
  }

  /** The route's stops in order, the goal's place among them; none before there is a goal. */
  function route() {
    const { start, goal, end } = s.points;
    if (!goal) return null;
    const up = start ? s.vias.up : [];
    const stops = [
      ...(start ? [at(start), ...up] : []),
      at(goal),
      ...(end ? [...s.vias.down, at(end)] : []),
    ];
    return { stops, goal: start ? 1 + up.length : 0 };
  }
  const pairs = () => {
    const r = route();
    return r?.stops.slice(1).map((b, i) => [r.stops[i]!, b] as const) ?? [];
  };
  /** Legs still to route: none while the route goes straight or keeps its upload. */
  const pending = () => (mode() === 'follow' ? pairs().filter(([a, b], i) => !legOf(a, b, i)) : []);
  const settled = () => pending().length === 0;

  const routing = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function routeLegs() {
    if (routing.current) return;
    routing.current = true;
    try {
      let next = pending()[0];
      while (next && !s.dragging) {
        const [a, b] = next;
        const key = routedKey(a, b);
        const { stops, goal } = route()!;
        const i = stops.indexOf(a);
        const leg = await router
          .between(a, b, [legEnd(i, stops.length, goal), legEnd(i + 1, stops.length, goal)])
          .catch(() => [a, b]);
        if (!alive.current) return;
        setRouted(key, leg);
        next = pending()[0];
      }
    } finally {
      routing.current = false;
    }
  }
  const isSettled = settled();
  /** Legs still routing, a point held or the step leaving: undo and redo wait. */
  const busy = !isSettled || s.dragging || !!s.waiting;
  // Vue's watch on [pending, dragging]: any change may leave a leg to route; the guard keeps one run.
  useEffect(() => {
    if (!isSettled && !s.dragging) void routeLegs();
  });

  /** A leg the ways didn't lead along (a point far off them): it goes straight, and the panel says so. */
  const gap =
    mode() === 'follow' && pairs().some(([a, b], i) => !flown(i) && isGap(legOf(a, b, i) ?? []));

  /** The line along the stops, a leg still loading straight meanwhile. */
  function routeLine(): LngLat[] | null {
    const p = pairs();
    if (p.length === 0) return null;
    return p.flatMap(([a, b], i) => {
      const leg = legOf(a, b, i) ?? [a, b];
      return i === 0 ? leg : leg.slice(1);
    });
  }
  const shownLine = useMemo(
    () => (mode() === 'fixed' ? props.fixedLine! : mode() === 'follow' ? routeLine() : null),
    [s.points, s.vias, s.turned, s.routedVersion, network, follow],
  );
  useEffect(() => void props.onLine?.(shownLine), [shownLine]);
  useEffect(() => void props.onChange?.({ ...s.points }), [s.points]);
  // The legs as known so far, again as each one routes: one still routing is kept empty, never as
  // its straight stand-in (`given` would hold that as drawn).
  const opened = useRef({ points: s.points, vias: s.vias });
  useEffect(() => {
    if (s.points === opened.current.points && s.vias === opened.current.vias) return;
    const r = route();
    const known = mode() === 'follow' ? pairs().map(([a, b], i) => legOf(a, b, i) ?? []) : [];
    const track = r && r.stops.length > 1 ? { points: r.stops, legs: known, goal: r.goal } : null;
    props.onPlan?.({ points: { ...s.points }, track }, s.active);
  }, [s.points, s.vias, s.active, s.routedVersion, s.turned]);

  // ── Shaping the line: points between the stops (D13) ──
  /** The route's stops that are points between (not its start, goal or end), by their index; none going straight. */
  function viaIndices() {
    const r = route();
    if (!r || mode() !== 'follow') return [];
    return r.stops.flatMap((_, i) => (legEnd(i, r.stops.length, r.goal) === 'via' ? [i] : []));
  }

  /** The points between spliced at the route's stop `index`: on the way up before the goal, down after it. */
  function spliceVias(index: number, drop: number, ...add: LngLat[]) {
    const goal = route()?.goal ?? 0;
    const side = index <= goal ? 'up' : 'down';
    const list = [...s.vias[side]];
    list.splice(side === 'up' ? index - 1 : index - goal - 1, drop, ...add);
    s.vias = { ...s.vias, [side]: list };
  }

  /** Each leg's handle to pull a point out of, once the leg follows its way; none while a point is held. */
  const handles = () =>
    mode() === 'follow' && !s.dragging
      ? pairs().map(([a, b], i) => {
          const leg = legOf(a, b, i);
          return leg && legHandle(leg, s.zoom);
        })
      : [];

  // The points between and the handles as the drawer draws them; the page draws the line and the stops.
  const editLayer = useRef<ReturnType<typeof createTrackDrawLayer> | null>(null);
  function drawEdits() {
    const r = route();
    const shown = handles();
    editLayer.current?.update(
      { points: viaIndices().length ? r!.stops : [], legs: [], goal: r?.goal },
      [],
      shown,
      [],
      s.pickedVia !== null
        ? (r?.stops[s.pickedVia] ?? null)
        : s.pickedLeg !== null
          ? (shown[s.pickedLeg] ?? null)
          : null,
    );
  }
  useEffect(drawEdits, [
    s.points,
    s.vias,
    s.turned,
    s.routedVersion,
    s.zoom,
    s.dragging,
    s.pickedVia,
    s.pickedLeg,
    network,
    follow,
  ]);

  // ── Gestures: a tap selects (or sets the active point), a press on a point or a leg's handle drags it ──

  /** What lies under `spot` within fingertip reach: a stop first (the places), then a point between, then a handle. */
  function grabAt(spot: Point): Grab | null {
    const m = live.current.props.map!;
    const nearest = (spots: readonly (LngLat | null)[]) => {
      let best = -1;
      let bestDistance = coarse() ? 24 : 12;
      spots.forEach((p, i) => {
        const d = p ? m.project(p).dist(spot) : Infinity;
        if (d <= bestDistance) {
          best = i;
          bestDistance = d;
        }
      });
      return best;
    };
    const stop = nearest(ROUTE_STEPS.map((step) => s.points[step] && at(s.points[step]!)));
    if (stop >= 0) return { kind: 'stop', step: ROUTE_STEPS[stop]! };
    const stops = route()?.stops ?? [];
    const vias = viaIndices();
    const via = nearest(stops.map((p, i) => (vias.includes(i) ? p : null)));
    if (via >= 0) return { kind: 'via', index: via };
    const handle = nearest(handles());
    return handle >= 0 ? { kind: 'handle', leg: handle } : null;
  }

  const gesture = useRef<{
    drag: { grab: Grab; from: Point; to: LngLat | null } | null;
    /** A drag ends in a click event too; that one must not set a point. */
    dragged: boolean;
  }>({ drag: null, dragged: false });

  function onClick(e: MapMouseEvent) {
    const g = gesture.current;
    if (g.dragged) {
      g.dragged = false;
      return;
    }
    const hit = grabAt(e.point);
    // As on iOS and Android (owner, 2026-11-30): a tap never removes. A stop becomes the active
    // point; a point between or a leg's handle is selected, and a tap on the selected one lets it go.
    if (hit?.kind === 'stop') {
      s.active = hit.step;
      s.pickedVia = null;
      s.pickedLeg = null;
    } else if (hit?.kind === 'via') {
      s.pickedLeg = null;
      s.pickedVia = s.pickedVia === hit.index ? null : hit.index;
    } else if (hit?.kind === 'handle') {
      s.pickedVia = null;
      s.pickedLeg = s.pickedLeg === hit.leg ? null : hit.leg;
    } else if (
      s.pickedVia !== null ||
      s.pickedLeg !== null ||
      !live.current.props.routeHit?.(e.point)
    )
      tapMap([e.lngLat.lng, e.lngLat.lat]);
  }

  /** A map tap: a selected leg goes through there, a selected point between moves there, else the active point is set. */
  function tapMap(to: LngLat) {
    const [leg, via] = [s.pickedLeg, s.pickedVia];
    s.pickedLeg = null;
    s.pickedVia = null;
    if (leg === null && via === null) {
      setAndAdvance(s.active, { lng: to[0], lat: to[1] });
      return;
    }
    history.record();
    // Its legs wait until it has landed on its way, as after a drag.
    s.dragging = true;
    if (leg !== null) {
      spliceVias(leg + 1, 0, to);
      // The new point is selected: it moves on, or the bin takes it out again.
      s.pickedVia = leg + 1;
      void land(leg + 1, to);
    } else {
      spliceVias(via!, 1, to);
      void land(via!, to);
    }
  }

  /** The bin: the selected point between, else the active start or end (never the goal). */
  function removable(): { via: number } | { step: RouteStep } | null {
    if (s.pickedVia !== null) return { via: s.pickedVia };
    if (s.pickedLeg === null && s.active !== 'goal' && s.points[s.active])
      return { step: s.active };
    return null;
  }
  function removeSelected() {
    const target = removable();
    if (!target) return;
    s.pickedVia = null;
    if ('step' in target) {
      clear(target.step);
      return;
    }
    history.record();
    spliceVias(target.via, 1);
  }

  /**
   * "Reverse direction" (track-drawing "Reverse the drawn line"): start and end trade places, the
   * goal stays, and the points between and every leg run the other way along the same path, kept
   * in `turned`: nothing is routed anew.
   */
  function reverse() {
    const r = route();
    if (!r) return;
    history.record();
    const stops = [...r.stops].reverse();
    const legs = pairs();
    s.turned = new Map(
      legs.flatMap(([a, b], i) => {
        // Leg i, turned around, is leg j now.
        const j = legs.length - 1 - i;
        const leg = legOf(a, b, i);
        return leg ? [[pairKey(stops[j]!, stops[j + 1]!), [...leg].reverse()] as const] : [];
      }),
    );
    s.points = { start: s.points.end, goal: s.points.goal, end: s.points.start };
    s.vias = { up: [...s.vias.down].reverse(), down: [...s.vias.up].reverse() };
    // The row stays on the same place: the start it was is the end now.
    s.active = s.active === 'start' ? 'end' : s.active === 'end' ? 'start' : s.active;
    s.pickedVia = null;
    s.pickedLeg = null;
  }

  function onPress(e: MapMouseEvent | MapTouchEvent) {
    if ('touches' in e.originalEvent && e.originalEvent.touches.length > 1) return;
    const hit = grabAt(e.point);
    if (!hit) return;
    // Holds the map still: this gesture moves the point, not the map.
    e.preventDefault();
    gesture.current.drag = { grab: hit, from: e.point, to: null };
  }

  function onMove(e: MapMouseEvent | MapTouchEvent) {
    const drag = gesture.current.drag;
    if (!drag) {
      if (!coarse())
        live.current.props.map!.getCanvas().style.cursor = grabAt(e.point) ? 'grab' : 'crosshair';
      return;
    }
    // Under 4 px it is a tap on the point, not a drag.
    if (!drag.to && e.point.dist(drag.from) < 4) return;
    if (!drag.to) {
      // One step back undoes the whole drag; a selection by index may point elsewhere after.
      history.record();
      s.pickedVia = null;
      s.pickedLeg = null;
    }
    const to: LngLat = [e.lngLat.lng, e.lngLat.lat];
    drag.to = to;
    s.dragging = true;
    const { grab } = drag;
    if (grab.kind === 'stop') {
      const p = s.points[grab.step];
      if (p) setPoint(grab.step, { ...p, location: { lng: to[0], lat: to[1] } });
    } else if (grab.kind === 'via') {
      spliceVias(grab.index, 1, to);
    } else {
      // Pulled out of its leg: from here on a point between, moved like one.
      spliceVias(grab.leg + 1, 0, to);
      drag.grab = { kind: 'via', index: grab.leg + 1 };
    }
  }

  function onRelease() {
    const g = gesture.current;
    const held = g.drag;
    g.drag = null;
    if (!held?.to) {
      s.dragging = false;
      return;
    }
    g.dragged = true;
    // A touch drag fires no click to reset it.
    setTimeout(() => (g.dragged = false), 0);
    const { grab, to } = held;
    if (grab.kind === 'via') {
      void land(grab.index, to);
      return;
    }
    if (grab.kind === 'stop') {
      s.active = grab.step;
      // Elsewhere now: named and measured again, as a new tap would be.
      place(grab.step, { lng: to[0], lat: to[1] });
    }
    s.dragging = false;
  }

  /**
   * A point between let go lands on the way the leg before it reaches there, as a point dragged in
   * the drawer does — a stop is a place and stays where it was set, a point between only says which
   * way — and that leg is the one it came by; the leg on follows the ways from there.
   */
  async function land(index: number, spot: LngLat) {
    const before = route()!.stops[index - 1]!;
    const radius = tapSnapM(spot[1], live.current.props.map?.getZoom() ?? TOUR_ZOOM, coarse());
    const { to, line } = await router
      .resolve(before, spot, radius)
      .catch(() => ({ to: spot, line: null }));
    // Moved again, or taken out, meanwhile: that stands.
    if (alive.current && route()?.stops[index] === spot) {
      if (line && !isGap(line)) setRouted(routedKey(before, to), line);
      spliceVias(index, 1, to);
    }
    s.dragging = false;
  }

  // Handlers bound once call the latest render's functions.
  const handlers = useRef({ onClick, onPress, onMove, onRelease, close });
  handlers.current = { onClick, onPress, onMove, onRelease, close };

  useEffect(() => {
    // A point handed over still unnamed (the next day starting at a goal) is looked up like a new one.
    ROUTE_STEPS.forEach((step) => {
      const p = s.points[step];
      if (p?.loading) place(step, p.location);
    });
    // The points it opens with (the next day's start, the form's route) fill the view beside the panel.
    frameRoute(null, Math.max(map?.getZoom() ?? 0, OPEN_ZOOM), true);
    showActiveDay('instant');
    const lookupsNow = lookups.current;
    if (!map) return () => ROUTE_STEPS.forEach((step) => lookupsNow[step]?.abort());

    editLayer.current = createTrackDrawLayer(map, 'route-plan-edit');
    editLayer.current.setup();
    drawEdits();
    const onZoom = () => (s.zoom = map.getZoom());
    map.on('zoom', onZoom);

    const events = [
      ['click', (e: MapMouseEvent) => handlers.current.onClick(e)],
      ['mousedown', (e: MapMouseEvent) => handlers.current.onPress(e)],
      ['touchstart', (e: MapTouchEvent) => handlers.current.onPress(e)],
      ['mousemove', (e: MapMouseEvent) => handlers.current.onMove(e)],
      ['touchmove', (e: MapTouchEvent) => handlers.current.onMove(e)],
      ['mouseup', () => handlers.current.onRelease()],
      ['touchend', () => handlers.current.onRelease()],
      ['touchcancel', () => handlers.current.onRelease()],
    ] as const;
    for (const [event, handler] of events) map.on(event, handler as never);
    // Double-tap zoom would read as two points.
    map.doubleClickZoom.disable();
    map.getContainer().classList.add('route-planning');
    if (!coarse()) map.getCanvas().style.cursor = 'crosshair';

    return () => {
      ROUTE_STEPS.forEach((step) => lookupsNow[step]?.abort());
      map.off('zoom', onZoom);
      editLayer.current?.remove();
      editLayer.current = null;
      for (const [event, handler] of events) map.off(event, handler as never);
      map.doubleClickZoom.enable();
      map.getContainer().classList.remove('route-planning');
      map.getCanvas().style.cursor = '';
    };
  }, []);

  const firstDay = useRef(true);
  useEffect(() => {
    if (firstDay.current) {
      firstDay.current = false;
      return;
    }
    showActiveDay();
  }, [props.day]);

  // Escape leaves the route step only — before the drawer beside it (desktop) reads it as closing the form.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (search.listOpen) search.listOpen = false;
      else if (s.confirmingClose) s.confirmingClose = false;
      else handlers.current.close();
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, []);

  // ── Numbers ──
  /**
   * Distance, time, climb and descent of the line, from the terrain under it: held while a leg
   * loads (no blank in between, no guess) and changed once, to the final numbers. Going straight,
   * the climb comes from the points' heights.
   */
  const measuring = useRef(0);
  const currentMode = mode();
  useEffect(() => {
    const timer = setTimeout(() => {
      const run = ++measuring.current;
      if (currentMode === 'straight' || !shownLine) {
        s.lineNumbers = null;
        return;
      }
      if (!isSettled) return;
      void getTrackProfile(shownLine)
        .catch(() => null)
        .then((profile) => {
          if (run !== measuring.current) return;
          const metrics = profileMetrics(shownLine, profile);
          s.lineNumbers = {
            line: shownLine,
            metrics,
            minutes:
              profile &&
              tourMinutes(
                metrics,
                { tourTypes: live.current.props.tourTypes ?? [] },
                currentPace(),
              ),
          };
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [currentMode, isSettled, shownLine]);

  // The climb from the points' heights, held while a point is being measured.
  const climbRef = useRef(routeClimb(s.points));
  if (!ROUTE_STEPS.some((step) => s.points[step]?.loading)) climbRef.current = routeClimb(s.points);
  const climb = climbRef.current;
  const numbers =
    currentMode !== 'straight'
      ? s.lineNumbers
      : climb && { metrics: { distance: null, ...climb }, minutes: null };
  /** The line is there, its numbers on their way. */
  const measuringLine = !numbers && !!shownLine;

  // ── Panel ──
  /** What to do next: move what is selected, set the point at hand, else select to shape the line. */
  const instruction =
    s.pickedLeg !== null
      ? t('map.plan.hint.selectedLeg')
      : s.pickedVia !== null
        ? `${t('map.plan.hint.selected')} ${t('map.plan.hint.remove')}`
        : !s.points[s.active]
          ? tk(`map.plan.hint.${s.active}`)
          : currentMode === 'follow' && pairs().length
            ? t('map.plan.hint.select')
            : t('map.plan.hint.move');
  /** A point still being named: reversing waits, so its name lands on the right end. */
  const naming = ROUTE_STEPS.some((step) => s.points[step]?.loading);

  /** A leg is on its way along the ways (not while a point is held: it waits to be let go). */
  const finding = !isSettled && !s.dragging;

  /** The figures still stand for the line before this one. */
  const outdated =
    !s.dragging && currentMode !== 'straight' && !!numbers && s.lineNumbers?.line !== shownLine;

  /** What the legs follow, in words — or that a leg is on its way, or found none. */
  const followStatus =
    currentMode === 'fixed'
      ? t('map.plan.follow.fixed')
      : currentMode === 'straight'
        ? t('map.plan.saveTrack.off')
        : router.issue === 'unavailable'
          ? t('map.plan.follow.unavailable')
          : finding
            ? t('map.plan.follow.finding')
            : gap
              ? t('map.plan.follow.gap')
              : tk(`map.plan.follow.${network ?? 'ways'}`);

  function currentPlan(): RoutePlan {
    const r = route();
    const track =
      mode() === 'follow' && r && r.stops.length > 1
        ? {
            points: r.stops,
            legs: pairs().map(([a, b], i) => legOf(a, b, i) ?? [a, b]),
            goal: r.goal,
          }
        : null;
    return { points: { ...s.points }, track };
  }

  function finish(then: (plan: RoutePlan) => void) {
    if (settled()) then(currentPlan());
    else s.waiting = then;
  }
  useEffect(() => {
    const then = s.waiting;
    if (isSettled && then) {
      s.waiting = null;
      then(currentPlan());
    }
  }, [isSettled]);

  // On a phone the panel is a bottom sheet: bottom toasts (`--sheet-inset`) rise above its buttons,
  // and the camera frames above it. Docked left on desktop, it leaves the centred toasts clear.
  const publishInset = useSheetInset();
  useEffect(() => void publishInset(isDesktop ? 0 : height), [isDesktop, height]);

  // ── Route options (phone) ──
  // The trail layers and the follow switch fold away behind the footer's options button, so the
  // sheet holds the points, the next step and the buttons, and the map keeps the screen
  // (polish-web D10). On a desktop they always show.
  const foldable = !isDesktop;
  const folded = foldable && compact;

  const { days, day, back } = props;
  const points = s.points;
  const active = s.active;

  return createPortal(
    <>
      <div className={c('planner-search', { 'planner-search--open': search.listOpen })}>
        {online && (
          <SearchInput
            ref={searchInput}
            value={search.query}
            onChange={(q) => (search.query = q)}
            className={c('search-field')}
            placeholder={
              active === 'goal'
                ? t('tours.picker.search.placeholder')
                : t('tours.picker.search.placeholderAccess')
            }
            label={t('tours.picker.search.label')}
            data-testid="planner-search"
            onEnter={() => choose(search.results[0])}
          >
            {search.query && (
              <BaseIconButton
                name="close"
                size="sm"
                label={t('tours.picker.search.clear')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => (search.query = '')}
              />
            )}
          </SearchInput>
        )}
        <Transition name="results" cls={c}>
          {online && search.listOpen && (
            <LocationSearchResults
              results={search.results}
              failed={search.failed}
              onChoose={choose}
            />
          )}
        </Transition>
      </div>

      <section
        ref={panel}
        className={c('planner')}
        aria-label={props.title}
        data-testid="route-planner"
      >
        {/* Leave on the left, as the form's head and the app's sheet; undo and redo at the top
            right, in reach at every height (the app's edit actions). */}
        <header className={c('head')}>
          <BaseIconButton
            name={back ? 'arrow_back' : 'close'}
            variant="tonal"
            label={back ? t('map.plan.back') : t('tours.picker.cancelBtn')}
            data-testid="planner-cancel"
            onClick={back ? props.onCancel : close}
          />
          {days && days.length > 1 ? (
            <nav
              ref={dayStrip}
              className={c('days')}
              aria-label={t('tours.creation.daysLabel')}
              data-testid="planner-days"
            >
              {days.map((label, i) => (
                <button
                  key={i}
                  type="button"
                  className={c('day', { 'day--active': i === day })}
                  aria-current={i === day ? 'step' : undefined}
                  data-testid={`planner-day-${i}`}
                  onClick={() => i !== day && finish((plan) => props.onSelectDay(i, plan))}
                >
                  {label}
                </button>
              ))}
            </nav>
          ) : (
            <h2 className={c('title')}>{props.title}</h2>
          )}
          <EditActions
            id="planner"
            undo={{ onPress: history.undo, disabled: !history.canUndo || busy }}
            redo={{ onPress: history.redo, disabled: !history.canRedo || busy }}
            // Not for an uploaded track kept as it is, nor a way down flown to a landing.
            reverse={
              currentMode === 'fixed' || landsByAir({ tourTypes: props.tourTypes ?? [] })
                ? undefined
                : { onPress: reverse, disabled: pairs().length === 0 || busy || naming }
            }
            remove={{ onPress: removeSelected, disabled: !removable() || busy }}
          />
        </header>

        {s.confirmingClose && (
          <div
            className={c('discard')}
            role="alertdialog"
            aria-labelledby="planner-discard-title"
            data-testid="planner-discard"
          >
            <p id="planner-discard-title" className={c('discard-text')}>
              <BaseIcon name="warning" className={c('discard-icon')} />
              {t('tours.creation.discard')}
            </p>
            <div className={c('discard-actions')}>
              <BaseButton
                type="button"
                variant="secondary"
                size="sm"
                data-testid="planner-discard-keep"
                onClick={() => (s.confirmingClose = false)}
              >
                {t('tours.creation.keepEditing')}
              </BaseButton>
              <BaseButton
                type="button"
                variant="danger"
                size="sm"
                data-testid="planner-discard-confirm"
                onClick={props.onCancel}
              >
                {t('contacts.shared.discardBtn')}
              </BaseButton>
            </div>
          </div>
        )}

        <div
          ref={body}
          className={c('body')}
          data-testid="planner-body"
          onClickCapture={(e) => {
            if (performance.now() - introClosedAt.current < 400) e.stopPropagation();
          }}
        >
          {/* Start · goal · end side by side, the app's segmented look: the point the next tap sets
            sits on the white pill, each set one shows its name and height. */}
          <div
            className={c('stops')}
            role="group"
            aria-label={t('map.plan.stepsLabel')}
            data-tab-indicator
            style={
              {
                '--tab-index': ROUTE_STEPS.indexOf(active),
                '--tab-count': ROUTE_STEPS.length,
              } as React.CSSProperties
            }
          >
            {ROUTE_STEPS.map((kind) => {
              const point = points[kind];
              return (
                <button
                  key={kind}
                  type="button"
                  className={c('stop', { 'stop--set': !!point })}
                  aria-pressed={active === kind}
                  data-testid={`planner-step-${kind}`}
                  onClick={() => (s.active = kind)}
                >
                  <span className={c('stop-head')}>
                    <BaseIcon
                      name={kind === 'end' && roundTripSet ? 'u_turn_left' : STEP_ICONS[kind]}
                      size="sm"
                      className={c('stop-mark')}
                    />
                    {tk(`map.plan.step.${kind}`)}
                    {point && !point.loading && point.elevation != null && (
                      <span className={c('stop-height')}>{formatElevation(point.elevation)}</span>
                    )}
                  </span>
                  {point?.loading ? (
                    <span className={c('stop-skeleton')} aria-hidden="true" />
                  ) : (
                    // Swiss place names, mostly German: they hyphenate as such in every language.
                    <span className={c('stop-value')} lang={point?.name ? 'de' : undefined}>
                      {point
                        ? point.name || t('map.plan.unnamed')
                        : kind === 'goal'
                          ? t('map.plan.required')
                          : t('map.plan.optional')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* The route's numbers on a line of their own, once there is a line. */}
          {numbers ? (
            <p
              className={c('numbers', { 'numbers--stale': finding || outdated })}
              role="status"
              data-testid="planner-climb"
            >
              <RouteNumbers metrics={numbers.metrics} minutes={numbers.minutes} />
            </p>
          ) : measuringLine ? (
            <p className={c('numbers numbers--pending')} role="status">
              {t('map.plan.measuring')}
            </p>
          ) : null}

          {/* What to do next, and the one thing the point at hand offers beside it. */}
          <div className={c('next')}>
            <p className={c('status')} role="status">
              <span className={c('instruction')}>{instruction}</span>
            </p>
            {active !== 'goal' && points[active] ? (
              <BaseIconButton
                name="delete"
                variant="tonal"
                data-testid={`planner-remove-${active}`}
                label={t('map.plan.removeStep', { step: tk(`map.plan.step.${active}`) })}
                onClick={() => clear(active)}
              />
            ) : active === 'end' && points.start ? (
              <BaseButton
                variant="secondary"
                size="sm"
                className={c('step-action')}
                data-testid="planner-roundTrip"
                onClick={roundTrip}
              >
                <BaseIcon name="u_turn_left" size="sm" />
                {t('map.plan.roundTrip')}
              </BaseButton>
            ) : active === 'start' && !points.start && nextStep(points, 'start') !== 'start' ? (
              <BaseButton
                variant="text"
                size="sm"
                className={c('step-action')}
                data-testid="planner-skip"
                onClick={skip}
              >
                {t('map.plan.skip')}
              </BaseButton>
            ) : null}
          </div>

          {/* Under what it explains, so the points stay in sight while it is read. */}
          {introOpen && (
            <div
              className={c('intro')}
              role="note"
              aria-labelledby="planner-intro-title"
              data-testid="planner-intro"
            >
              <div className={c('intro-head')}>
                <p ref={introTitle} id="planner-intro-title" className={c('intro-title')}>
                  <BaseIcon name="help" className={c('intro-icon')} />
                  {ta('map.plan.intro.title')}
                </p>
                <BaseButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  className={c('intro-ok')}
                  data-testid="planner-intro-ok"
                  onClick={closeIntro}
                >
                  {ta('map.plan.intro.ok')}
                </BaseButton>
              </div>
              {ta('map.plan.intro.body')
                .split('\n\n')
                .map((text) => (
                  <p key={text} className={c('intro-body')}>
                    {text}
                  </p>
                ))}
            </div>
          )}

          <div
            id="planner-fold"
            className={c('fold', { 'fold--folded': folded })}
            inert={folded}
            data-testid="planner-options"
          >
            <div className={c('fold-body')}>
              {props.hint && <p className={c('route-hint')}>{props.hint}</p>}

              {/* The trail overlays, as in the drawing panel: the menu's layers are hidden while picking. */}
              <div
                className={c('overlays')}
                role="group"
                aria-label={t('map.layers.overlays.title')}
                data-testid="planner-overlays"
              >
                {TRAIL_OVERLAYS.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className={c('chip', {
                      'chip--on': activeOverlays.includes(o.id),
                      'chip--snapping': follow && network === o.id,
                    })}
                    aria-pressed={activeOverlays.includes(o.id)}
                    onClick={() => useMapStore.getState().toggleOverlay(o.id)}
                  >
                    <BaseIcon name={o.icon} size="sm" />
                    {t(o.labelKey as never)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* The next day from this one's end, a row with its hint as in the apps and the form (owner,
            2026-12-15: «Näch…» in the footer of a narrow phone said nothing). */}
          {props.canAddDay && (
            <button
              type="button"
              className={c('next-day')}
              disabled={!points.goal || !!s.waiting}
              data-testid="planner-next-day"
              onClick={() => finish((plan) => props.onNextDay(plan))}
            >
              <BaseIcon name="add" className={c('next-day-icon')} />
              <span className={c('next-day-text')}>
                <span className={c('next-day-title')}>{t('map.plan.nextDay')}</span>
                <span className={c('next-day-hint')}>{t('tours.form.nextDayHint')}</span>
              </span>
            </button>
          )}

          {/* "Save GPX track" (owner, 2026-11-30): out of the options, it decides whether there is a line. */}
          <div
            className={c('follow', {
              'follow--off': currentMode !== 'follow',
              'follow--gap': gap && !finding,
            })}
            data-testid="planner-follow"
          >
            {currentMode === 'follow' && finding ? (
              <span className={c('follow-icon follow-spinner')} aria-hidden="true" />
            ) : (
              <BaseIcon
                name={currentMode === 'follow' ? 'route' : 'timeline'}
                size="sm"
                className={c('follow-icon')}
              />
            )}
            <span className={c('follow-text')}>
              <span className={c('follow-label')}>{t('map.plan.saveTrack.label')}</span>
              <span className={c('follow-status')}>{followStatus}</span>
            </span>
            <FollowSwitch
              value={follow}
              label={t('map.plan.saveTrack.label')}
              onChange={(v) => props.onFollowChange?.(v)}
              testId="planner-follow-switch"
            />
          </div>
        </div>

        <div className={c('actions')}>
          {foldable && (
            <BaseIconButton
              name="tune"
              size="lg"
              variant="tonal"
              label={t('map.plan.options')}
              aria-expanded={!folded}
              aria-controls="planner-fold"
              className={c({ 'options--open': !folded })}
              data-testid="planner-options-toggle"
              onClick={() => props.onCompactChange?.(!compact)}
            />
          )}
          <BaseIconButton
            name="help"
            size="lg"
            variant="tonal"
            label={ta('map.plan.intro.open')}
            aria-expanded={introOpen}
            data-testid="planner-intro-toggle"
            onClick={toggleIntro}
          />
          <BaseButton
            variant="primary"
            className={c('done')}
            disabled={!points.goal || !!s.waiting}
            data-testid="planner-done"
            onClick={() => {
              introSeen();
              finish((plan) => props.onDone(plan));
            }}
          >
            {props.doneLabel}
          </BaseButton>
        </div>
      </section>
    </>,
    document.body,
  );
}
