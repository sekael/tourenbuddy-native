import { router, usePathname } from 'expo-router';
import { LngLatBounds, type Map as MapLibreMap, type Point } from 'maplibre-gl';
import { useEffect, useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';

import {
  dropKept,
  handOver,
  keepSoon,
  takeKeptDraft,
  useKeptDraft,
  type KeptDraft,
} from '@/core/drafts/drafts';
import { takeLink } from '@/core/links/resolve';
import { createLogger } from '@/core/logging/logger';
import { connectivity, isOnline } from '@/core/offline/online';
import { BaseButton } from '@/core/web/base-button.web';
import { classes } from '@/core/web/classes';
import { DialogWindow } from '@/core/web/dialog-window.web';
import { ErrorSnackbar } from '@/core/web/error-snackbar.web';
import { FeedbackSheet } from '@/core/web/feedback-sheet.web';
import { PlaceSurface } from '@/core/web/place-panel.web';
import { Transition } from '@/core/web/transition.web';
import { useIsDesktop } from '@/core/web/use-media-query.web';
import { useNextTick } from '@/core/web/use-next-tick.web';
import { useReactive } from '@/core/web/use-reactive.web';
import { useScrollLock } from '@/core/web/use-scroll-lock.web';
import { sheetInset } from '@/core/web/use-sheet-inset.web';
import { useSnackbar } from '@/core/web/use-snackbar.web';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import { spanDayKeys } from '@/features/calendar/domain/calendar-dates';
import { ContactsListSheet } from '@/features/contacts/presentation/web/contacts-list-sheet.web';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { FriendRequestsSheet } from '@/features/friendships/presentation/web/friend-requests-sheet.web';
import {
  drawnEnds,
  sameTrack,
  trackFromLine,
  trackLine,
  withGoal,
  type DrawnTrack,
} from '@/features/map/domain/drawn-track';
import type { LngLat, Trail } from '@/features/map/domain/entities/trail';
import {
  ROUTE_STEPS,
  type PlannedPoint,
  type RoutePlan,
  type RoutePoints,
  type RouteStep,
} from '@/features/map/domain/route-plan';
import { snapNetworkFor } from '@/features/map/domain/snap-network';
import { InboxOverlay } from '@/features/notifications/presentation/web/inbox-overlay.web';
import { useInboxStore } from '@/features/notifications/presentation/stores/inbox-store';
import { useNotificationsStore } from '@/features/notifications/presentation/stores/notifications-store';
import {
  OnboardingTourBanner,
  tourSlideCls,
} from '@/features/onboarding/presentation/web/onboarding-tour-banner.web';
import {
  OnboardingWelcome,
  welcomeCls,
} from '@/features/onboarding/presentation/web/onboarding-welcome.web';
import {
  ONBOARDING_STEPS,
  type TourSurface,
} from '@/features/onboarding/presentation/web/onboarding-steps.web';
import { demoContacts, demoTour } from '@/features/onboarding/presentation/demo-entries';
import { useOnboardingTourStore } from '@/features/onboarding/presentation/web/onboarding-tour-store.web';
import {
  useOnboardingTour,
  type StageContext,
} from '@/features/onboarding/presentation/web/use-onboarding-tour.web';
import type { TourType } from '@/features/tours/data/models/tour-type';
import type { TourLegs } from '@/features/tours/domain/legs';
import { isSameGoal } from '@/features/tours/domain/distance';
import { reviveDraftDates, type TourDraft } from '@/features/tours/domain/entities/tour';
import {
  nextSegmentSeed,
  outingKey,
  outingSegments,
  spanDays,
} from '@/features/tours/domain/outing';
import type {
  CreationStage,
  StagePayload,
  StageRoute,
} from '@/features/tours/presentation/web/creation-stages.web';
import { OutingOverviewSheet } from '@/features/tours/presentation/web/outing-overview-sheet.web';
import {
  TourCreationDialog,
  type TourCreationHandle,
} from '@/features/tours/presentation/web/tour-creation-dialog.web';
import { TourInfoSheet } from '@/features/tours/presentation/web/tour-info-sheet.web';
import { TourListSheet } from '@/features/tours/presentation/web/tour-list-sheet.web';
import {
  resetTourFilters,
  showFriendTours,
  useListedTourIds,
} from '@/features/tours/presentation/web/use-tour-filters.web';
import type { PointChange } from '@/features/tours/presentation/web/use-swisstopo-fill.web';
import { navTask } from '@/features/shell/presentation/web/nav-bar.web';
import { useTourAttachmentsStore } from '@/features/tours/presentation/stores/tour-attachments-store';
import { useTourSuggestionsStore } from '@/features/tours/presentation/stores/tour-suggestions-store';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';
import { UserProfileSheet } from '@/features/user/presentation/web/user-profile-sheet.web';
import { useUserProfileStore } from '@/features/user/presentation/stores/user-profile-store';

import { computeBarState } from './compute-bar-state.web';
import { frameBounds, frameTours, isBoundsVisible, ROUTE_ZOOM } from './frame-tour.web';
import { MapActionOverlay } from './map-action-overlay.web';
import styles from './map-page.module.css';
import { MapLegendSheet, MapSheet } from './map-sheet.web';
import { useMapStore, type DraftStage } from './map-store.web';
import { OfflineDownloadSheet } from './offline-download-sheet.web';
import { OfflineManageSheet } from './offline-manage-sheet.web';
import { OfflineRegionDraw } from './offline-region-draw.web';
import { OfflineRegionOutline } from './offline-region-outline.web';
import { PlaceSearch } from './place-search.web';
import { planFromRoute } from './plan-from-route.web';
import { RoutePlanner } from './route-planner.web';
import { TourActionBar } from './tour-action-bar.web';
import { TourenbuddyMap } from './tourenbuddy-map.web';
import { TrackDrawer } from './track-drawer.web';
import { useMyLocation } from './use-my-location.web';
import { TrailCard } from './trail-card.web';
import { TRAIL_LOOKUP_MIN_ZOOM } from './trail-layers.web';
import { useInboxNavigation } from './use-inbox-navigation.web';
import { legEnd, skiTilesTemplate, useLegRouter } from './use-leg-router.web';
import { useTrailLookup } from './use-trail-lookup.web';

const c = classes(styles);
const log = createLogger('MapPage');

type OverlayName =
  | 'feedback'
  | 'profile'
  | 'contacts'
  | 'tours'
  | 'tour'
  | 'outing'
  | 'tour-creation'
  | 'friend-requests'
  | 'inbox'
  | 'offline-manage'
  | 'offline-download'
  | 'trail-info'
  | 'map-sheet'
  | 'legend'
  | 'place-search';

/** The web's places over the map (polish-web D2): Contacts and Profile, and the map itself. */
type Place = 'map' | 'contacts' | 'profile';
const PLACE_OF: Partial<Record<OverlayName, Place>> = {
  contacts: 'contacts',
  'friend-requests': 'contacts',
  profile: 'profile',
  inbox: 'profile',
  feedback: 'profile',
};
const placeOf = (overlay: OverlayName | null): Place => (overlay && PLACE_OF[overlay]) ?? 'map';
const placeOfPath = (path: string): Place =>
  path === '/contacts' ? 'contacts' : path === '/profile' ? 'profile' : 'map';

/** A tour being created as kept for a reload (#40): each day's goal, values and drawing. */
type KeptCreation = {
  stages: {
    goal: { lng: number; lat: number };
    draft: TourDraft | null;
    drawing: DrawnTrack | null;
  }[];
  active: number;
  segmentAnchorId: string | null;
  splitAnchor: boolean;
  dayOffset: number;
  dayCount: number | null;
  /** Absent in a copy kept before the steps kept their work. */
  step?: KeptStep | null;
};

/** What a stage's form shows the map. */
type StageLive = {
  tourTypes?: TourType[];
  legs?: TourLegs | null;
  start?: { lng: number; lat: number } | null;
  end?: { lng: number; lat: number } | null;
  track?: LngLat[] | null;
};

/** The route step: which stage it plans (`stages.length` = a new one), from what. */
type PlannerState = {
  initial: RoutePoints;
  step: RouteStep;
  stage: number;
  /** A new stage's form seed (the next day's, an added segment's). */
  seed: TourDraft | null;
  /** The stage's drawing, its goal marked: the route goes on from it. */
  track: DrawnTrack | null;
  /** The stage's uploaded track, which the route keeps as it is. */
  fixedLine: LngLat[] | null;
  /** The first stage this round of planning made (or edits): "Continue" opens its details. */
  first: number;
  /** An open tour's route, edited (its form waits behind): no stages, no days. */
  edit?: boolean;
  /**
   * The plan a reload interrupted (#40): the step opens on it, while `initial` and `track` stay as
   * the step first had them, so Done still tells what changed.
   */
  resume?: RoutePlan;
};

/** The route step or the drawing open when the page was left (#40), with its work so far. */
type KeptStep =
  | { at: 'plan'; planner: PlannerState; plan: RoutePlan; following: boolean; active?: RouteStep }
  | { at: 'draw'; drawing: DrawnTrack };

const NO_ROUTE: RoutePoints = { start: null, goal: null, end: null };
// The overlays an early quit of the guided tour can reopen as they were.
const RESTORABLE_ORIGINS = new Set<OverlayName>([
  'feedback',
  'profile',
  'contacts',
  'friend-requests',
  'inbox',
  'tours',
  'offline-manage',
]);
// ponytail: mirrors of `.side-drawer { width }`, `--nav-rail-width` and `--place-panel-width`
// (tokens.css, polish-web), which grow with the reader's text size up to a cap (#100): the same
// clamp, read when the map frames something. Measure the elements if they ever get more rules.
const grown = (min: number, rem: number, max: number) =>
  Math.min(
    max,
    Math.max(min, rem * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)),
  );
const sideDrawerWidth = () => grown(400, 25, 500);
const navRailWidth = () => 12 + grown(88, 5.5, 110);
const placePanelWidth = () => grown(400, 25, 500) + 16;
/** The draft framed this close at most: a short day out still fills the map. */
const DRAFT_ZOOM = 14;

const frames = () =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

/**
 * The PWA's map page (`map-page.vue` there), ported line by line: the map, its controls and every
 * sheet over it (one at a time), the route step and tour creation, track drawing, offline regions,
 * the ski route lookup and the guided tour.
 */
export function MapPage() {
  'use no memo';
  const { t, i18n } = useTranslation('web');
  const tk = t as unknown as (key: string) => string;
  const locale = i18n.language;
  const isDesktop = useIsDesktop();
  const nextTick = useNextTick();

  const isPickingLocation = useMapStore((s) => s.isPickingLocation);
  const isDrawingTrack = useMapStore((s) => s.isDrawingTrack);
  const isDrawingRegion = useMapStore((s) => s.isDrawingRegion);
  const selectedTourId = useMapStore((s) => s.selectedTourId);
  const selectedOutingKey = useMapStore((s) => s.selectedOutingKey);
  const activeOverlays = useMapStore((s) => s.activeOverlays);
  const trailCard = useMapStore((s) => s.trailCard);
  const previewTourTypes = useMapStore((s) => s.previewTourTypes);
  const previewLegs = useMapStore((s) => s.previewLegs);
  const previewGoal = useMapStore((s) => s.previewGoal);
  const mapStore = useMapStore.getState;
  const tours = useToursStore((s) => s.tours);
  const friendTours = useToursStore((s) => s.friendTours);
  const isAuthenticated = useAuthStore((s) => s.user !== null);
  const reopenSignal = useOnboardingTourStore((s) => s.reopenSignal);
  const online = useStore(connectivity, (s) => s.online);
  const coveredBySheet = useStore(sheetInset, (s) => s.px);

  const s = useReactive(() => ({
    map: null as MapLibreMap | null,
    /**
     * The map's style has loaded, so layers can be added to it. The planner and the track drawer
     * wait for it: after a reload with a route being planned they opened before a slow style had
     * arrived, and adding their layer threw (#100).
     */
    mapStyled: false,
    mapBearing: 0,
    activeOverlay: null as OverlayName | null,
    offlineBbox: null as [number, number, number, number] | null,
    stages: [] as CreationStage[],
    activeStage: 0,
    stageLive: {} as Record<string, StageLive>,
    /** The outing a new stage joins: a segment added to a tour, or a saved tour split into days. */
    segmentAnchorId: null as string | null,
    splitAnchor: false,
    dayOffset: 0,
    dayCount: null as number | null,
    /** The creation was brought back after a reload before Save (#40). */
    creationRestored: false,
    /** The last save was refused or lost: the dialog, opened again, says so at its top (#100). */
    creationFailed: false,
    planner: null as PlannerState | null,
    plannerRun: 0,
    plannerPoints: null as RoutePoints | null,
    plannerLine: null as LngLat[] | null,
    followWays: true,
    plannerCompact: true,
    drawingLive: null as DrawnTrack | null,
    /** A tour's start and end drafts as they were before its track was drawn: cancel puts them back. */
    endsBeforeDrawing: null as {
      start: { lng: number; lat: number } | null;
      end: { lng: number; lat: number } | null;
    } | null,
    /** The route step left for a ski route's card, to come back to when the card closes. */
    pausedPlanner: null as PlannerState | null,
    sheetTransition: 'sheet' as 'sheet' | 'sheet-swap',
    trackSeed: null as DrawnTrack | null,
    editDrawnTrack: null as DrawnTrack | null,
    outingOrigin: null as 'list' | null,
    isPickingForEdit: false,
    pendingFlyTo: false,
    tourDetailOrigin: null as 'list' | 'outing' | 'cal-seasons' | 'cal-planned' | null,
    tourDetailOriginDay: null as string | null,
    /** The recommendation the open tour was picked from: Back shows its day again. */
    recommendation: null as { tourId: string; day: string; scrollTop: number } | null,
    editContactId: null as string | null,
    /** What an open tour's route step changed, for its form. */
    editPicks: null as PointChange[] | null,
    /** An open tour's previews before its route step: cancel puts them back. */
    previewsBefore: null as {
      goal: { lng: number; lat: number } | null;
      start: { lng: number; lat: number } | null;
      end: { lng: number; lat: number } | null;
      track: LngLat[] | null;
    } | null,
    profileSection: undefined as 'notifications' | 'password' | undefined,
    showCalendarFeatureNotice: false,
    noticeInfo: false,
    /** The draft held on the map while a save is under way, until the real markers replace it. */
    heldPreview: null as DraftStage[] | null,
    sheetMounted: false,
    /** Offline maps were opened from the map sheet: their way back leads there. */
    offlineFromSheet: false,
  }));
  const creationRef = useRef<TourCreationHandle | null>(null);
  /**
   * The open step's work, as it changes (#40): the route step's plan once changed, the drawing
   * as drawn (`drawnFrom`: as it opened), and whether either was brought back by a reload.
   */
  const stepLive = useRef({
    plan: null as RoutePlan | null,
    /** The point the route step's next tap sets. */
    active: null as RouteStep | null,
    drawing: null as DrawnTrack | null,
    drawnFrom: null as string | null,
    resumed: false,
  });
  const tourOrigin = useRef<OverlayName | null>(null);

  const selectedTour =
    tours.find((x) => x.id === selectedTourId) ??
    friendTours.find((x) => x.id === selectedTourId) ??
    null;
  const allTours = [...tours, ...friendTours];
  const selectedOutingSegments = outingSegments(allTours, selectedOutingKey);

  // Overlay switching: a sheet replacing another uses `sheet-swap`, from and to the bare map the
  // full `sheet` slide (set before the change, as Vue's sync watcher did).
  function setOverlay(next: OverlayName | null) {
    if (next === s.activeOverlay) return;
    s.sheetTransition = next !== null && s.activeOverlay !== null ? 'sheet-swap' : 'sheet';
    s.activeOverlay = next;
  }

  function clearTourPreview() {
    const m = mapStore();
    m.setPreviewGoal(null);
    m.setPreviewTourTypes(null);
    m.setPreviewStart(null);
    m.setPreviewEnd(null);
    m.setPreviewTrack(null);
  }

  function closePlanner() {
    // An open tour's switch was its own: a new tour's first plan starts on.
    if (s.planner?.edit) s.followWays = true;
    stepLive.current.plan = null;
    stepLive.current.active = null;
    s.planner = null;
    s.plannerPoints = null;
    s.plannerLine = null;
    mapStore().setPickingLocation(false);
  }

  function resetTourCreationState() {
    // Saved or dropped: a copy kept while the page was hidden is stale (#40).
    dropKept('tour-create');
    s.stages = [];
    s.creationRestored = false;
    s.creationFailed = false;
    s.activeStage = 0;
    s.stageLive = {};
    s.segmentAnchorId = null;
    s.splitAnchor = false;
    s.dayOffset = 0;
    s.dayCount = null;
    s.pausedPlanner = null;
    s.followWays = true;
    s.plannerCompact = true;
    if (s.planner) closePlanner();
    // The save path holds the draft markers through the round trip (`heldPreview`).
    clearTourPreview();
  }

  /** Opens an overlay, closing any previously open overlay first. */
  function openOverlay(name: OverlayName) {
    if (s.activeOverlay === name) return;
    if (name !== 'tour') s.recommendation = null;
    if (s.activeOverlay === 'tour' && name !== 'tour') {
      mapStore().selectTour(null);
      clearTourPreview();
      s.tourDetailOrigin = null;
      s.tourDetailOriginDay = null;
    }
    // Overview → segment keeps the outing's origin for the way back.
    if (s.activeOverlay === 'outing' && name !== 'outing' && name !== 'tour') {
      mapStore().selectOuting(null);
      s.outingOrigin = null;
    }
    if (s.activeOverlay === 'tour-creation' && name !== 'tour-creation') resetTourCreationState();
    setOverlay(name);
  }

  /** Closes the open overlay, cleaning up its state. */
  function closeOverlay() {
    s.recommendation = null;
    if (s.activeOverlay === 'tour') {
      mapStore().selectTour(null);
      clearTourPreview();
      s.tourDetailOrigin = null;
      s.tourDetailOriginDay = null;
      s.outingOrigin = null;
    }
    if (s.activeOverlay === 'outing') {
      mapStore().selectOuting(null);
      s.outingOrigin = null;
    }
    if (s.activeOverlay === 'tour-creation') resetTourCreationState();
    setOverlay(null);
  }

  // --- Guided tour -----------------------------------------------------------------------------
  // The tour knows only abstract surfaces; this page owns the overlays and the menu, so it
  // translates each surface into open and close calls, starting from what is already on screen.
  async function stageTourSurface(
    surface: TourSurface,
    ctx: StageContext,
    from: TourSurface | null,
  ) {
    /** A place through the navigation, as a user would get there (polish-web D9). */
    async function openViaNav(place: 'contacts' | 'profile', hintKey: string) {
      if (placeOf(s.activeOverlay) === place) {
        openOverlay(place);
        return;
      }
      closeOverlay();
      await ctx.spotlight(`[data-tour="nav-${place}"]`, hintKey);
      openOverlay(place);
    }
    /** The map sheet through the map button; already open, it stays. */
    async function showMapSheet() {
      if (s.activeOverlay === 'map-sheet') return;
      closeOverlay();
      await ctx.spotlight('[data-tour="open-map-sheet"]', 'onboarding.tour.nav.mapLayers');
      openOverlay('map-sheet');
    }
    switch (surface) {
      case 'profile': {
        // The Notifications and Calendar sync rows' summaries come from fetches: load them first.
        const notifications = useNotificationsStore.getState();
        const prefsReady = notifications.prefs ? null : notifications.loadPrefs();
        if (s.activeOverlay !== 'profile')
          await openViaNav('profile', 'onboarding.tour.nav.profile');
        await prefsReady;
        break;
      }
      case 'contacts':
        await openViaNav('contacts', 'onboarding.tour.nav.contacts');
        break;
      case 'friend-requests':
        if (from !== 'contacts') await openViaNav('contacts', 'onboarding.tour.nav.contacts');
        await ctx.spotlight(
          '[data-tour="open-friend-requests"]',
          'onboarding.tour.nav.friendRequests',
        );
        openOverlay('friend-requests');
        break;
      case 'tours':
        closeOverlay();
        await ctx.spotlight('[data-tour="open-tours"]', 'onboarding.tour.nav.tours');
        openOverlay('tours');
        break;
      case 'tour-bar':
        closeOverlay();
        break;
      case 'map-sheet':
      case 'map-layers-panel':
        await showMapSheet();
        break;
    }
    await nextTick();
  }

  const onboardingTour = useOnboardingTour({
    steps: ONBOARDING_STEPS,
    stage: stageTourSurface,
    cleanup: () => closeOverlay(),
    // Quit early: back to where the tour was started from, not a bare map.
    onDismissed: () => {
      if (tourOrigin.current && RESTORABLE_ORIGINS.has(tourOrigin.current))
        openOverlay(tourOrigin.current);
      tourOrigin.current = null;
    },
    // Ran to completion: on to the calendar, whose own gate decides about its tour.
    onCompleted: () => {
      mapStore().setPendingIntent({ startCalendarTour: true });
      router.push('/calendar');
    },
    saveTourStep: (n) => useUserProfileStore.getState().saveTourStep(n),
    dismissTourAtSignIn: () => useUserProfileStore.getState().dismissTourAtSignIn(),
    canAutoStart: () => {
      const profile = useUserProfileStore.getState().profile;
      return (
        isAuthenticated &&
        profile != null &&
        profile.onboardingTourShowAtSignIn === true &&
        !useUserProfileStore.getState().welcomeSkipped
      );
    },
    getResumeStep: () => useUserProfileStore.getState().profile?.onboardingTourLastStep ?? 0,
  });
  const tourRunning = onboardingTour.isRunning;
  const tourWelcome = onboardingTour.showWelcome;

  // Captured as the tour starts, before its first stage closes the overlay. A start from the
  // profile hands its origin over: the sheet closed itself before signalling.
  const wasRunning = useRef(false);
  const handedOrigin = useRef<OverlayName | null>(null);
  if (tourRunning && !wasRunning.current) {
    tourOrigin.current = handedOrigin.current ?? s.activeOverlay;
    handedOrigin.current = null;
  }
  wasRunning.current = tourRunning;

  function maybeShowCalendarFeatureNotice() {
    if (
      !onboardingTour.isRunningNow() &&
      !onboardingTour.showWelcomeNow() &&
      useUserProfileStore.getState().profile?.calendarFeatureNoticeShowAtSignIn === true
    )
      s.showCalendarFeatureNotice = true;
  }
  function dismissCalendarFeatureNotice() {
    s.showCalendarFeatureNotice = false;
    void useUserProfileStore.getState().dismissCalendarFeatureNotice();
  }

  // The map route never scrolls the document, for its whole lifetime: a canvas sliding under a
  // fixed crosshair would pick the wrong point.
  useScrollLock();

  // The guided tour's overlay lives on <body>: torn down when the page goes.
  useEffect(() => () => onboardingTour.stop(), []);

  // "Show app tour" in the profile sheet bumps this signal: resume at the last step.
  const firstSignal = useRef(reopenSignal);
  useEffect(() => {
    if (reopenSignal === firstSignal.current) return;
    // An early quit returns to the profile. Handed to the start capture above, which runs on the
    // next render and would otherwise overwrite it (Vue's sync watch ran before this line).
    handedOrigin.current = 'profile';
    onboardingTour.startTour(useUserProfileStore.getState().profile?.onboardingTourLastStep ?? 0);
  }, [reopenSignal]);

  function handleTourSelectedFromList(
    tourId: string,
    recommendedOn?: { day: string; scrollTop: number },
  ) {
    s.recommendation = recommendedOn ? { tourId, ...recommendedOn } : null;
    s.tourDetailOrigin = 'list';
    s.tourDetailOriginDay = null;
    mapStore().selectTour(tourId);
    openOverlay('tour');
  }

  function openOuting(key: string, origin: 'list' | null) {
    clearTourPreview();
    s.tourDetailOrigin = null;
    s.tourDetailOriginDay = null;
    s.outingOrigin = origin;
    // The selectedOutingKey effect swaps the sheet in.
    mapStore().selectOuting(key);
  }

  function handleTourInfoBack() {
    // A segment opened from its outing's overview goes back there.
    const key = selectedTour && outingKey(selectedTour);
    if (s.tourDetailOrigin === 'outing' && key) {
      openOuting(key, s.outingOrigin);
      return;
    }
    const origin = s.tourDetailOrigin;
    // Back to the day the detail was opened from, if the (maybe edited) span still covers it.
    const plannedDate = selectedTour?.plannedDate;
    const stored = s.tourDetailOriginDay;
    const spanKeys = plannedDate ? spanDayKeys(plannedDate, selectedTour?.endDate ?? null) : [];
    const originDay = stored && spanKeys.includes(stored) ? stored : (spanKeys[0] ?? null);
    s.tourDetailOriginDay = null;
    s.tourDetailOrigin = null;
    mapStore().selectTour(null);
    clearTourPreview();
    if (origin === 'cal-seasons' || origin === 'cal-planned') {
      router.push({
        pathname: '/calendar',
        params: {
          view: origin === 'cal-seasons' ? 'seasons' : 'planned',
          ...(origin === 'cal-planned' && originDay ? { day: originDay } : {}),
        },
      });
      return;
    }
    setOverlay('tours');
  }

  /** The navigator's outing link: the overview inherits the list origin the segment had. */
  function handleInfoSheetOpenOuting(key: string) {
    const fromList =
      s.tourDetailOrigin === 'list' ||
      (s.tourDetailOrigin === 'outing' && s.outingOrigin === 'list');
    openOuting(key, fromList ? 'list' : null);
  }

  function handleOpenSegment(tourId: string) {
    s.tourDetailOrigin = 'outing';
    s.tourDetailOriginDay = null;
    mapStore().selectTour(tourId);
  }

  function handleOutingBack() {
    mapStore().selectOuting(null);
    s.outingOrigin = null;
    setOverlay('tours');
  }

  // --- Route step --------------------------------------------------------------------------------
  function openPlanner(state: PlannerState) {
    s.planner = state;
    s.plannerLine = null;
    s.plannerRun += 1;
    mapStore().setPickingLocation(true);
  }

  function pointOf(
    location: { lng: number; lat: number } | null,
    name: string | null,
    elevation: number | null,
  ) {
    return location && { location, name: name || null, elevation, loading: false };
  }

  /** The route step for a new stage: its seed's start set, its goal next. */
  function planStage(seed: TourDraft | null, lookupStart = false, first = s.stages.length) {
    const start =
      seed &&
      pointOf(seed.startPoint, lookupStart ? null : seed.startPointName, seed.startPointElevation);
    if (start && lookupStart) start.loading = true;
    openPlanner({
      initial: { ...NO_ROUTE, start },
      step: start ? 'goal' : 'start',
      stage: s.stages.length,
      seed: seed && lookupStart ? { ...seed, startPointName: null } : seed,
      track: null,
      fixedLine: null,
      first,
    });
  }

  /** "New segment on the map": the route step for its goal, from where the outing finishes. */
  function handleAddSegment(anchorId: string) {
    const anchor = tours.find((x) => x.id === anchorId);
    if (!anchor) return;
    const segments = outingSegments(tours, outingKey(anchor));
    const prev = segments.at(-1) ?? anchor;
    closeOverlay();
    s.segmentAnchorId = anchorId;
    s.dayOffset = Math.max(segments.length, 1);
    planStage(nextSegmentSeed(prev), !prev.endPoint);
  }

  /** "Split into daily stages": the tour keeps its first day, the next one's route step opens. */
  function handleSplitTour(anchorId: string) {
    const anchor = tours.find((x) => x.id === anchorId);
    if (!anchor?.plannedDate || !anchor.endDate) return;
    const segments = outingSegments(tours, outingKey(anchor));
    closeOverlay();
    s.segmentAnchorId = anchorId;
    s.splitAnchor = true;
    s.dayOffset = Math.max(segments.length, 1);
    s.dayCount = s.dayOffset - 1 + spanDays({ start: anchor.plannedDate, end: anchor.endDate });
    planStage(nextSegmentSeed({ ...anchor, endDate: null }), !anchor.endPoint);
  }

  /** "Plan as tour" on a ski route: the creation form on its summit, its line as the track. */
  async function handlePlanFromRoute(trail: Trail) {
    const plan = trail.route && (await planFromRoute(trail.route, trail.lines, locale));
    if (!plan) return;
    const { goal, seed, track } = plan;
    closeOverlay();
    s.stages = [{ key: crypto.randomUUID(), goal, seed, picks: null, drawnTrack: track }];
    openOverlay('tour-creation');
  }

  function handleEditContact(contactId: string) {
    s.editContactId = contactId;
    openOverlay('contacts');
  }

  function handleContactsClose() {
    s.editContactId = null;
    closeOverlay();
  }

  /** A friend's contact detail → their tours: the list on Friends, filtered to them. */
  function handleShowFriendTours(userId: string) {
    s.editContactId = null;
    showFriendTours(userId);
    openOverlay('tours');
  }

  // The map shows what a narrowed list shows, only while the list itself is open.
  const listedTourIds = useListedTourIds();
  const mapListedTourIds = s.activeOverlay === 'tours' ? listedTourIds : null;

  const { openEntry: openInboxEntry, snackbar: inboxSnackbar } = useInboxNavigation({
    overlay: (name) => openOverlay(name),
    tour: (tourId) => {
      closeOverlay();
      mapStore().selectTour(tourId);
    },
  });

  function openNotificationSettings() {
    s.profileSection = 'notifications';
    openOverlay('profile');
  }

  function handleOpenFriendRequests() {
    s.editContactId = null;
    openOverlay('friend-requests');
  }

  /** The map area the open drawer (desktop) or sheet (phone) covers: camera moves frame beside it. */
  const placeOpen = placeOf(s.activeOverlay) !== 'map';
  const mapCovered = isDesktop
    ? placeOpen
      ? { left: navRailWidth() + placePanelWidth() }
      : s.activeOverlay
        ? { left: navRailWidth(), right: sideDrawerWidth() }
        : { left: navRailWidth() }
    : { bottom: coveredBySheet };
  const latest = useRef({ selectedTour, selectedOutingSegments, mapCovered });
  latest.current = { selectedTour, selectedOutingSegments, mapCovered };

  /** Frame the open tour, or every segment of the open outing. */
  async function flyToSelectedTour() {
    if (!latest.current.selectedTour && latest.current.selectedOutingSegments.length === 0) return;
    await nextTick();
    // The sheet may still be waiting for the previous one to leave: deferred until it mounts.
    if (!isDesktop && !s.sheetMounted) {
      s.pendingFlyTo = true;
      return;
    }
    s.pendingFlyTo = false;
    // Let the sheet fit its content first, so the camera frames against its resting height.
    if (!isDesktop) await frames();
    const {
      selectedTour: tour,
      selectedOutingSegments: segments,
      mapCovered: covered,
    } = latest.current;
    const framed = tour ? [tour] : segments;
    if (!s.map || framed.length === 0) return;
    frameTours(s.map, framed, covered);
  }

  function handleResetBearing() {
    s.map?.easeTo({ bearing: 0, pitch: 0, duration: 300 });
  }

  function handleTourClicked(tourId: string) {
    // A tap while drawing or planning sets a point there instead; beside the creation form it
    // must not swap the unsaved tour for another.
    if (mapStore().isDrawingTrack || s.planner || s.activeOverlay === 'tour-creation') return;
    const all = [...useToursStore.getState().tours, ...useToursStore.getState().friendTours];
    const tour = all.find((x) => x.id === tourId);
    const key = tour ? outingKey(tour) : null;
    const { selectedOutingKey: openKey } = mapStore();
    const open = all.find((x) => x.id === mapStore().selectedTourId);
    const focused = openKey ?? (open ? outingKey(open) : null);
    // A segment of an outing not open yet shows the whole outing first; inside it, the segment.
    if (key && key !== focused && outingSegments(all, key).length > 0) {
      openOuting(key, null);
      return;
    }
    if (key && key === openKey) s.tourDetailOrigin = 'outing';
    mapStore().selectTour(tourId);
    openOverlay('tour');
  }

  /** "+" (bar or list): a new tour starts on the map, with its start. */
  function startNewTour() {
    closeOverlay();
    mapStore().selectTour(null);
    resetTourCreationState();
    planStage(null);
  }

  /** The route step for a stage there is: its points, and its track to go on from. */
  function planSavedStage(index: number, step: RouteStep, first: number) {
    const route = creationRef.current?.routeOf(index);
    const stage = s.stages[index];
    if (!route || !stage) return;
    openPlanner({ ...plannerOf(route, stage.goal), step, stage: index, seed: null, first });
  }

  /**
   * A route a form holds, as the route step opens it. Its track, uploaded too, is a line to edit:
   * the stops stay on it, a moved one reroutes its legs (owner, 2026-11-30). "Save GPX track"
   * starts as the route is: on with a track.
   */
  function plannerOf(route: StageRoute, goal: { lng: number; lat: number }) {
    const drawing = route.drawing ?? (route.fixedLine && trackFromLine(route.fixedLine));
    const track = drawing && withGoal(drawing, [goal.lng, goal.lat]);
    s.followWays = !!drawing;
    return {
      initial: {
        goal: pointOf(goal, route.goal.name, route.goal.elevation),
        start:
          route.start && pointOf(route.start.location, route.start.name, route.start.elevation),
        end: route.end && pointOf(route.end.location, route.end.name, route.end.elevation),
      },
      track,
      // ponytail: a track passing over 200 m from its goal can't be cut there: it stays as it is,
      // its stops free. Snap them onto it if such tracks turn up.
      fixedLine: drawing && !track ? trackLine(drawing) : null,
    };
  }

  /** An open tour's "Edit on the map": the route step, as a new tour's. */
  function handleEditRoute(route: StageRoute) {
    if (!selectedTour) return;
    const m = mapStore();
    s.previewsBefore = {
      goal: m.previewGoal,
      start: m.previewStart,
      end: m.previewEnd,
      track: m.previewTrack,
    };
    openPlanner({
      ...plannerOf(route, m.previewGoal ?? selectedTour.goal),
      step: 'goal',
      stage: 0,
      seed: null,
      first: 0,
      edit: true,
    });
  }

  /** An open tour's route step: its points and line ride on the map as drafts beside the saved. */
  function showPlanned(points: RoutePoints) {
    if (!selectedTour) return;
    const m = mapStore();
    const goal = points.goal?.location ?? null;
    m.setPreviewGoal(draftIfChanged(goal, selectedTour.goal));
    m.setPreviewStart(
      draftIfChanged(points.start?.location ?? null, selectedTour.startPoint ?? null),
    );
    m.setPreviewEnd(draftIfChanged(points.end?.location ?? null, selectedTour.endPoint ?? null));
  }

  /** What moved in the route step, for the form: a found name and height go along. */
  function changedPoints(before: RoutePoints, after: RoutePoints): PointChange[] {
    return ROUTE_STEPS.flatMap((type): PointChange[] => {
      const [was, now] = [before[type], after[type]];
      if (!now) return was && type !== 'goal' ? [{ type, location: null }] : [];
      if (
        was &&
        !was.loading &&
        was.location.lng === now.location.lng &&
        was.location.lat === now.location.lat
      )
        return [];
      const found = now.loading ? {} : { name: now.name ?? undefined, elevation: now.elevation };
      return [{ type, location: now.location, ...found }];
    });
  }

  /** The route step's plan onto its stage (a new one is added), its line along the ways as track. */
  function commitPlan(state: PlannerState, { points, track }: RoutePlan): boolean {
    const goal = points.goal?.location;
    if (!goal) return false;
    const picks = changedPoints(state.initial, points);
    const drawnTrack = trackChange(state, track);
    if (state.stage >= s.stages.length)
      s.stages = [
        ...s.stages,
        { key: crypto.randomUUID(), goal, seed: state.seed, picks, drawnTrack },
      ];
    else
      s.stages = s.stages.map((x, i) =>
        i === state.stage ? { ...x, goal, picks, drawnTrack: drawnTrack ?? x.drawnTrack } : x,
      );
    openOverlay('tour-creation');
    return true;
  }

  /**
   * What the route step did to the track, for the form: a new one, one of no points ("Save GPX
   * track" off: the tour's goes, uploaded too), or null (as it was).
   */
  function trackChange(state: PlannerState, track: DrawnTrack | null): DrawnTrack | null {
    if (!s.followWays) return state.track || state.fixedLine ? { points: [], legs: [] } : null;
    return track && !(state.track && sameTrack(track, state.track)) ? track : null;
  }

  /** An open tour's route step done: its form takes the points and the track. */
  function finishEditPlan(state: PlannerState, { points, track }: RoutePlan) {
    if (!points.goal) return;
    s.editPicks = changedPoints(state.initial, points);
    s.editDrawnTrack = trackChange(state, track);
    s.previewsBefore = null;
    closePlanner();
  }

  function handlePlannerDone(plan: RoutePlan) {
    const state = s.planner;
    if (state?.edit) {
      finishEditPlan(state, plan);
      return;
    }
    if (!state || !commitPlan(state, plan)) return;
    // A split span goes on day by day: the next day's route step follows at once.
    if (
      state.seed &&
      state.stage === s.stages.length - 1 &&
      s.dayCount &&
      s.dayOffset + s.stages.length < s.dayCount
    ) {
      void planNextDay(state, plan.points);
      return;
    }
    closePlanner();
    s.activeStage = Math.min(state.first, s.stages.length - 1);
    void frameDraft();
  }

  /** "+ Next day" in the route step: this day kept, the next one planned from where it ends. */
  function handlePlannerNextDay(plan: RoutePlan) {
    const state = s.planner;
    if (state && commitPlan(state, plan)) void planNextDay(state, plan.points);
  }

  async function planNextDay(state: PlannerState, { goal, end }: RoutePoints) {
    const index = state.stage;
    s.activeStage = index;
    // The day's form is there from the next render on: the next day is seeded from it.
    await nextTick();
    const draft = creationRef.current?.snapshotOf(index) ?? state.seed;
    if (!draft || !goal) {
      closePlanner();
      return;
    }
    planStage(
      nextSegmentSeed({
        ...draft,
        goalName: goal.name ?? null,
        elevation: goal.elevation,
        endPoint: end?.location ?? null,
        endPointName: end?.name ?? null,
        endPointElevation: end?.elevation ?? null,
        goal: goal.location,
      }),
      !end && !goal.name,
      state.first,
    );
  }

  /** A day's pill in the route step: this day kept (or dropped without a goal), that one opened. */
  async function handlePlannerSelectDay(index: number, plan: RoutePlan) {
    const state = s.planner;
    if (!state) return;
    commitPlan(state, plan);
    s.activeStage = index;
    await nextTick();
    if (s.planner === state) planSavedStage(index, 'goal', Math.min(state.first, index));
    if (s.planner === state) closePlanner();
  }

  /** Leaving the route step: back to the form as it was, or with none yet, no tour at all. */
  function handlePlannerCancel() {
    const before = s.planner?.edit ? s.previewsBefore : null;
    closePlanner();
    if (before) {
      const m = mapStore();
      m.setPreviewGoal(before.goal);
      m.setPreviewStart(before.start);
      m.setPreviewEnd(before.end);
      m.setPreviewTrack(before.track);
      s.previewsBefore = null;
    } else if (s.stages.length === 0) resetTourCreationState();
  }

  /** "+ Next day", or a span split into days: the route step of the day after the last stage. */
  function handleNextDay(split?: number) {
    const last = s.stages.length - 1;
    const draft = creationRef.current?.snapshotOf(last);
    const stage = s.stages[last];
    if (!draft || !stage) return;
    if (split) s.dayCount = s.dayOffset + last + split;
    planStage(
      nextSegmentSeed({ ...draft, goal: stage.goal }),
      !draft.endPoint && !draft.goalName,
      s.stages.length,
    );
  }

  /** The ways a moved start's leg follows: the stage's own activities and the shown trail layers. */
  const handoverTypes = useRef<readonly TourType[]>([]);
  const handoverRouter = useLegRouter({
    network: () => snapNetworkFor(mapStore().activeOverlays, handoverTypes.current),
    skiTemplate: () => skiTilesTemplate(s.map),
    maxTiles: 64,
  });

  /** The day before now ends elsewhere: this day starts there too, its first leg along the ways. */
  async function handleHandoverMoved(
    index: number,
    {
      location,
      name,
      elevation,
    }: { location: { lng: number; lat: number }; name: string; elevation: number | null },
  ) {
    const key = s.stages[index]?.key;
    const drawing = creationRef.current?.routeOf(index)?.drawing;
    s.stages = s.stages.map((x) =>
      x.key === key
        ? { ...x, picks: [{ type: 'start', location, name: name || undefined, elevation }] }
        : x,
    );
    const from: LngLat = [location.lng, location.lat];
    if (
      !key ||
      !drawing ||
      drawing.points.length < 2 ||
      drawing.goal === 0 ||
      isSameGoal(location, { lng: drawing.points[0]![0], lat: drawing.points[0]![1] }, 1)
    )
      return;
    handoverTypes.current = s.stageLive[key]?.tourTypes ?? [];
    const leg = await handoverRouter
      .between(from, drawing.points[1]!, ['stop', legEnd(1, drawing.points.length, drawing.goal)])
      .catch(() => [from, drawing.points[1]!]);
    const at = s.stages.findIndex((x) => x.key === key);
    // Drawn anew meanwhile: that drawing stands.
    if (at < 0 || creationRef.current?.routeOf(at)?.drawing !== drawing) return;
    const track: DrawnTrack = {
      ...drawing,
      points: [from, ...drawing.points.slice(1)],
      legs: [leg, ...drawing.legs.slice(1)],
    };
    s.stages = s.stages.map((x) => (x.key === key ? { ...x, drawnTrack: track } : x));
  }

  /** A later stage dropped: the one before it shows. */
  function handleRemoveStage(index: number) {
    const key = s.stages[index]?.key;
    s.stages = s.stages.filter((_, i) => i !== index);
    if (key) {
      const { [key]: _gone, ...rest } = s.stageLive;
      s.stageLive = rest;
    }
    s.activeStage = Math.max(0, index - 1);
  }

  function handleStageChange(index: number, change: StageLive) {
    const key = s.stages[index]?.key;
    if (key) s.stageLive = { ...s.stageLive, [key]: { ...s.stageLive[key], ...change } };
  }

  const creationTitle = s.splitAnchor
    ? t('tours.creation.splitTitle')
    : s.segmentAnchorId
      ? t('tours.outing.addTitle')
      : t('tours.creation.title');

  /** "Day 2" past the first stage; "Day 2 of 3" while laying out a split span. */
  function dayTitle(stage: number) {
    const n = s.dayOffset + stage + 1;
    return s.dayCount && n <= s.dayCount
      ? t('tours.creation.dayOf', { n, count: s.dayCount })
      : t('tours.creation.day', { n });
  }
  const planner = s.planner;
  const plannerTitle = !planner
    ? ''
    : planner.stage > 0 || s.segmentAnchorId
      ? dayTitle(planner.stage)
      : t('tours.creation.title');
  const plannerDays = Array.from(
    { length: planner ? Math.max(s.stages.length, planner.stage + 1) : 0 },
    (_, i) => t('tours.creation.day', { n: s.dayOffset + i + 1 }),
  );
  const plannerKey = planner && s.stages[planner.stage]?.key;
  const plannerTourTypes =
    (plannerKey && s.stageLive[plannerKey]?.tourTypes) || planner?.seed?.tourTypes || [];
  const plannerLegs = (plannerKey && s.stageLive[plannerKey]?.legs) || planner?.seed?.legs;

  /** The map's draft: every stage, the planned one as the route step has it. */
  function computeDraftStages(): DraftStage[] {
    const out: DraftStage[] = s.stages.map((x) => {
      const live = s.stageLive[x.key];
      return {
        goal: x.goal,
        startPoint: live?.start ?? null,
        endPoint: live?.end ?? null,
        tourTypes: live?.tourTypes ?? x.seed?.tourTypes ?? [],
        legs: null,
        track: live?.track ?? null,
      };
    });
    const state = s.planner?.edit ? null : s.planner;
    const points = s.plannerPoints;
    if (state && points) {
      const base = out[state.stage] ?? {
        tourTypes: state.seed?.tourTypes ?? [],
        legs: null,
        track: null,
      };
      out[state.stage] = {
        ...base,
        goal: points.goal?.location ?? null,
        startPoint: points.start?.location ?? null,
        endPoint: points.end?.location ?? null,
        track: s.plannerLine,
      };
      // The next day starting where this one ends shows its start moving along.
      const next = out[state.stage + 1];
      const [was, now] = [state.initial.end ?? state.initial.goal, points.end ?? points.goal];
      if (next?.startPoint && was && now && isSameGoal(next.startPoint, was.location, 1))
        out[state.stage + 1] = { ...next, startPoint: now.location };
    }
    // A drawing moves its stage's start, goal and end as it goes, as Done will set them (`drawnEnds`);
    // the drawer draws the line itself.
    const live = s.drawingLive;
    const drawn = out[s.activeStage];
    if (live && drawn) {
      const ll = (p: LngLat | null) => p && { lng: p[0], lat: p[1] };
      const marked = live.goal != null ? live.points[live.goal] : undefined;
      const { start, end } = drawnEnds(live, drawn.goal);
      out[s.activeStage] =
        marked || live.points.length > 1
          ? {
              ...drawn,
              goal: marked ? ll(marked) : drawn.goal,
              startPoint: ll(start),
              endPoint: ll(end),
              track: null,
            }
          : { ...drawn, track: null };
    }
    if (out.length < 2) return out;
    const current = state?.stage ?? s.activeStage;
    return out.map((x, i) => ({
      ...x,
      active: i === current,
      label: t('tours.creation.dayGoal', { n: s.dayOffset + i + 1 }),
    }));
  }
  const draftStages = computeDraftStages();
  const shownDraft = s.heldPreview ?? draftStages;
  const shownDraftKey = JSON.stringify(shownDraft);
  useEffect(() => {
    mapStore().setPreviewStages(shownDraft);
  }, [shownDraftKey]);
  // The active stage's activities pick what a drawing follows; its ways colour the profile.
  const activeLive = s.stageLive[s.stages[s.activeStage]?.key ?? ''];
  const [activeTypes, activeLegs] = [activeLive?.tourTypes, activeLive?.legs];
  useEffect(() => {
    if (s.stages.length > 0) mapStore().setPreviewTourTypes(activeTypes ?? [], activeLegs ?? null);
  }, [activeTypes, activeLegs]);

  /**
   * On desktop the drawer covers the map's right side: the draft fills the map beside it, with
   * `known` points its form hasn't reported yet (a form back after a reload, O-6).
   */
  async function frameDraft(known: LngLat[] = []) {
    if (!isDesktop) return;
    await nextTick();
    const points: LngLat[] = computeDraftStages().flatMap((x) => [
      ...[x.goal, x.startPoint, x.endPoint].flatMap((p) => (p ? [[p.lng, p.lat] as LngLat] : [])),
      ...(x.track ?? []),
    ]);
    points.push(...known);
    if (!s.map || points.length === 0) return;
    const bounds = points.reduce((b, p) => b.extend(p), new LngLatBounds());
    frameBounds(s.map, bounds, latest.current.mapCovered, { maxZoom: DRAFT_ZOOM });
  }

  function handlePointConsumed() {
    s.editPicks = null;
    s.editDrawnTrack = null;
  }

  /** The form asks to draw its track, going on from its current one. */
  function handleDrawTrack(seed: DrawnTrack | null, forEdit = false) {
    s.isPickingForEdit = forEdit;
    const { previewStart, previewEnd } = mapStore();
    s.endsBeforeDrawing = forEdit ? { start: previewStart, end: previewEnd } : null;
    s.trackSeed = seed;
    mapStore().setDrawingTrack(true);
  }

  /** The drawing is gone: nothing of it is kept for a reload. */
  function endDrawing() {
    stepLive.current = { ...stepLive.current, drawing: null, drawnFrom: null, resumed: false };
  }

  function handleTrackDrawn(track: DrawnTrack) {
    endDrawing();
    mapStore().setDrawingTrack(false);
    s.trackSeed = null;
    s.drawingLive = null;
    // The form takes the ends from here (they stay where the drawing showed them).
    s.endsBeforeDrawing = null;
    if (s.isPickingForEdit) s.editDrawnTrack = track;
    else {
      // The route's goal dragged elsewhere in the drawing moves the stage's goal: named there anew.
      const at = track.goal == null ? null : track.points[track.goal];
      const goal = at && { lng: at[0], lat: at[1] };
      s.stages = s.stages.map((x, i) => {
        if (i !== s.activeStage) return x;
        const moved = goal && !isSameGoal(goal, x.goal, 1);
        return moved
          ? { ...x, goal, picks: [{ type: 'goal', location: goal }], drawnTrack: track }
          : { ...x, drawnTrack: track };
      });
    }
    s.isPickingForEdit = false;
  }

  /**
   * An open tour's track being drawn: its start and end ride on the line's ends as Done will set
   * them (drafts beside the saved ones, as a picked point shows). A line of less than two points
   * leaves them as they were.
   */
  function showDrawnEnds(track: DrawnTrack) {
    const before = s.endsBeforeDrawing;
    if (!selectedTour || !before) return;
    if (track.points.length < 2) {
      mapStore().setPreviewStart(before.start);
      mapStore().setPreviewEnd(before.end);
      return;
    }
    const { start, end } = drawnEnds(track, mapStore().previewGoal ?? selectedTour.goal);
    const spot = (p: LngLat | null) => p && { lng: p[0], lat: p[1] };
    mapStore().setPreviewStart(draftIfChanged(spot(start), selectedTour.startPoint ?? null));
    mapStore().setPreviewEnd(draftIfChanged(spot(end), selectedTour.endPoint ?? null));
  }

  function handleTrackCancelled() {
    endDrawing();
    mapStore().setDrawingTrack(false);
    s.trackSeed = null;
    s.drawingLive = null;
    const before = s.endsBeforeDrawing;
    if (before) {
      mapStore().setPreviewStart(before.start);
      mapStore().setPreviewEnd(before.end);
    }
    s.endsBeforeDrawing = null;
    s.isPickingForEdit = false;
  }

  async function handleEditModeChange(editing: boolean) {
    if (!editing) {
      // Cancel or save: drop the previews and recenter on the (maybe updated) tour.
      clearTourPreview();
      await flyToSelectedTour();
    }
  }

  // A working start or end is a draft marker only where it differs from the saved point.
  function draftIfChanged(
    point: { lng: number; lat: number } | null,
    saved: { lng: number; lat: number } | null,
  ) {
    if (!point) return null;
    if (!saved) return point;
    return isSameGoal(point, saved) ? null : point;
  }

  // The map's own bottom messages: ski route lookups, a tour saved twice.
  const notice = useSnackbar();
  function showNotice(message: string, info: boolean) {
    s.noticeInfo = info;
    notice.show(message);
  }

  // My location (user-location): its messages at the map's bottom, as the other notices.
  const myLocation = useMyLocation(s.map, (message) => showNotice(message, false));

  // --- Ski route lookup --------------------------------------------------------------------------
  const trailLookup = useTrailLookup({
    map: () => s.map,
    locale: () => i18n.language,
    onError: () => showNotice(t('map.trail.lookupError'), false),
  });
  // A ski tile failing without HTTP status while online: the dataset moved on.
  useEffect(() => {
    const map = s.map;
    if (!map) return;
    const onError = (e: { sourceId?: string; error?: { status?: number } }) => {
      if (isOnline()) trailLookup.onMapError(e);
    };
    map.on('error', onError as never);
    return () => void map.off('error', onError as never);
  }, [s.map]);

  /** A new tour's route step: a tap on a marked ski route opens its card, to plan it as the tour. */
  const routesTappableInPick =
    !!s.planner &&
    !s.planner.edit &&
    s.stages.length === 0 &&
    !s.segmentAnchorId &&
    activeOverlays.includes('ski') &&
    online;
  const routesTappable = useRef(routesTappableInPick);
  routesTappable.current = routesTappableInPick;

  /** A tap the route step leaves to the page: one on a marked ski route, where the card opens. */
  function plannerRouteHit(point: Point) {
    return (
      routesTappable.current &&
      (s.map?.getZoom() ?? 0) >= TRAIL_LOOKUP_MIN_ZOOM &&
      trailLookup.hitTest(point).ids.length > 0
    );
  }

  async function openRouteFromPick(point: Point) {
    const hits = await trailLookup.lookup(point);
    const state = s.planner;
    if (!hits?.candidates.length || !routesTappable.current || !state) return;
    const points = s.plannerPoints ?? state.initial;
    s.pausedPlanner = {
      ...state,
      initial: points,
      step: points.goal ? 'end' : points.start ? 'goal' : 'start',
    };
    closePlanner();
    mapStore().showTrails(hits.candidates, hits.more);
    openOverlay('trail-info');
  }

  function handleTrailCardClose() {
    const resume = s.pausedPlanner;
    closeOverlay();
    if (resume) openPlanner(resume);
  }

  // The trail card is the one sheet about the map, so a tap looks up again; every other sheet
  // keeps "tap the map = close".
  async function handleMapBackgroundClick({ point }: { point: Point }) {
    const m = mapStore();
    if (m.isPickingLocation || m.isDrawingRegion) {
      if (plannerRouteHit(point)) await openRouteFromPick(point);
      return;
    }
    // The creation form beside the map keeps its unsaved tour: a stray click is no cancel.
    if (s.activeOverlay === 'tour-creation') return;
    const map = s.map;
    const otherSheet = s.activeOverlay !== null && s.activeOverlay !== 'trail-info';
    if (
      otherSheet ||
      !map ||
      !m.activeOverlays.includes('ski') ||
      map.getZoom() < TRAIL_LOOKUP_MIN_ZOOM
    ) {
      closeOverlay();
      return;
    }
    // Offline the routes still render but their details can't load.
    if (!isOnline()) {
      if (trailLookup.hitTest(point).ids.length > 0) showNotice(t('map.trail.offline'), true);
      closeOverlay();
      return;
    }
    const hits = await trailLookup.lookup(point);
    // null: failed or superseded. Another sheet opened meanwhile wins.
    if (!hits || (s.activeOverlay !== null && s.activeOverlay !== 'trail-info')) return;
    if (hits.candidates.length === 0) {
      closeOverlay();
      return;
    }
    mapStore().showTrails(hits.candidates, hits.more);
    openOverlay('trail-info');
  }

  // --- Offline maps: menu → manage sheet → draw a region or the whole map → download sheet --------
  function handleStartDrawRegion() {
    closeOverlay();
    mapStore().setDrawingRegion(true);
  }
  function handleRegionDrawn(bbox: [number, number, number, number]) {
    mapStore().setDrawingRegion(false);
    s.offlineBbox = bbox;
    openOverlay('offline-download');
  }
  function handleRegionDrawCancel() {
    mapStore().setDrawingRegion(false);
    openOverlay('offline-manage');
  }
  function handleDownloadWhole(bbox: [number, number, number, number]) {
    s.offlineBbox = bbox;
    openOverlay('offline-download');
  }
  function handleOfflineDownloadDone() {
    s.offlineBbox = null;
    openOverlay('offline-manage');
  }

  // A place's panel is not a sheet over the map: the capsule works beside it (polish-web D2).
  const barState = computeBarState({
    activeOverlay: placeOf(s.activeOverlay) === 'map' ? s.activeOverlay : null,
    isPickingLocation,
    speedDialOpen: false,
    isAuthenticated,
  });

  function dismissActive() {
    closeOverlay();
  }
  function handleBarTours() {
    if (barState.toursAction === 'dismiss') {
      dismissActive();
      return;
    }
    openOverlay('tours');
  }
  function handleBarAddTour() {
    if (barState.addTourAction === 'dismiss') {
      dismissActive();
      return;
    }
    if (barState.addTourAction === 'pick') startNewTour();
  }

  async function handleTourCreated(payloads: StagePayload[]) {
    // The anchor first, before closing resets it; the draft stays on the map through the save
    // until the real markers replace it, and goes on failure too.
    const anchorId = s.segmentAnchorId;
    const keepFirstDay = s.splitAnchor;
    const days = (anchorId ? s.dayOffset : 0) + payloads.length;
    const shown = computeDraftStages();
    // ponytail: one new tour only. Several days that were saved in part are not opened again.
    const held = payloads.length === 1 && !anchorId ? keptCreation() : null;
    closeOverlay();
    s.heldPreview = shown;
    try {
      await performCreate(payloads, anchorId, keepFirstDay, days);
    } catch (error) {
      // Refused by the server or lost on the way (#100): say so, and open the dialog again with
      // what it held, as a reload does, instead of losing what was typed.
      log.error('Tour not saved', error);
      const userId = useAuthStore.getState().user?.id;
      if (held && userId) {
        reopenKeptDraft({ kind: 'tour-create', userId, savedAt: Date.now(), value: held });
        // Not "the page reloaded before you saved": the dialog says what happened, at its top,
        // where it covers none of its buttons.
        s.creationRestored = false;
        s.creationFailed = true;
      } else showNotice(t('tours.infoSheet.saveFailed'), false);
    } finally {
      s.heldPreview = null;
    }
  }

  async function performCreate(
    payloads: StagePayload[],
    anchorId: string | null,
    keepFirstDay: boolean,
    days: number,
  ) {
    const toursStore = useToursStore.getState();
    const [only] = payloads;
    if (payloads.length === 1 && only && !anchorId) {
      // The same tour again (every field left as it came): open the one there is, not a copy.
      const twin = !useTourAttachmentsStore.getState().preUploadedByDraft[only.draftId]?.length
        ? await toursStore.dropIfDuplicate(only.draft, only.goal)
        : null;
      if (twin) {
        mapStore().selectTour(twin.id);
        showNotice(t('tours.creation.alreadyThere'), true);
        return;
      }
      await createStage(only, undefined);
      return;
    }
    // Stages: a split tour keeps its first day, the anchor joins (or mints) the outing, then each
    // stage after the last segment, in order, so a cancelled layout never leaves an outing behind.
    if (anchorId && keepFirstDay) await toursStore.keepFirstDay(anchorId);
    const outing = anchorId
      ? await toursStore.ensureOuting(anchorId)
      : { id: crypto.randomUUID(), name: null, position: 0 };
    if (!outing) return;
    const first = anchorId ? useToursStore.getState().nextInOuting(outing).position : 0;
    let lastId: string | null = null;
    for (const [i, stage] of payloads.entries())
      lastId = (await createStage(stage, { ...outing, position: first + i }, false)) ?? lastId;
    // One new segment opens as itself; a laid-out trip opens on its overview.
    const userId = useAuthStore.getState().user?.id;
    if ((payloads.length > 1 || keepFirstDay) && userId) {
      openOuting(outingKey({ userId, outing })!, null);
      showNotice(t('tours.creation.savedDays', { count: days }), true);
    } else if (lastId) mapStore().selectTour(lastId);
  }

  /** Create one stage; its attachments' rows follow (the bytes are already in Storage). */
  async function createStage(stage: StagePayload, outing: TourDraft['outing'], select = true) {
    const id = await useToursStore
      .getState()
      .createTourFromDraft(
        outing ? { ...stage.draft, outing } : stage.draft,
        stage.goal,
        stage.preUploadedTourId,
      );
    if (!id) return null;
    if (select) mapStore().selectTour(id);
    if (stage.draftId) await useTourAttachmentsStore.getState().commitStaged(stage.draftId, id);
    return id;
  }

  // --- Places (polish-web D2) --------------------------------------------------------------------
  // The address and the open overlay follow each other: each effect acts only when they disagree,
  // and only on its own change, so neither undoes the other.
  const pathname = usePathname();
  const place = placeOfPath(pathname);
  useEffect(() => {
    if (placeOf(s.activeOverlay) === place) return;
    if (place === 'map') closeOverlay();
    else openOverlay(place);
  }, [place]);
  const lastOverlay = useRef(s.activeOverlay);
  useEffect(() => {
    if (lastOverlay.current === s.activeOverlay) return;
    lastOverlay.current = s.activeOverlay;
    const next = placeOf(s.activeOverlay);
    if (next !== placeOfPath(window.location.pathname))
      router.replace(next === 'map' ? '/map' : `/${next}`);
  }, [s.activeOverlay]);
  // A desktop place's panel takes the map's left: the capsule centres beside it.
  useEffect(() => {
    document.documentElement.classList.toggle('place-open', placeOpen);
  }, [placeOpen]);
  // On a phone the navigation gives way while the map is in a task, and under a map sheet, as the
  // app's sheets cover its tab bar. (The page is its own stacking context: its sheets cannot rise
  // above the bar, so the bar steps aside.)
  const inTask =
    isPickingLocation ||
    isDrawingTrack ||
    isDrawingRegion ||
    s.planner !== null ||
    s.activeOverlay === 'tour-creation' ||
    (s.activeOverlay !== null && !placeOpen);
  useEffect(() => navTask.setState({ active: inTask }), [inTask]);
  useEffect(
    () => () => {
      navTask.setState({ active: false });
      document.documentElement.classList.remove('place-open');
    },
    [],
  );

  // --- Watchers ----------------------------------------------------------------------------------
  const first = useRef(true);
  // Leaving the tour list resets its search and filters; a tour or outing opened from it is "in" it.
  useEffect(() => {
    const name = s.activeOverlay;
    if (name !== 'tours' && name !== 'tour' && name !== 'outing') resetTourFilters();
    if (name !== 'profile') s.profileSection = undefined;
    if (name !== null && name !== 'map-sheet' && !name.startsWith('offline-'))
      s.offlineFromSheet = false;
    // One rule for every way out of the trail card: close, a tour, any other sheet.
    if (name !== 'trail-info') {
      mapStore().clearTrails();
      s.pausedPlanner = null;
    }
  }, [s.activeOverlay]);
  // Keep the open sheet in step when the selection changes elsewhere.
  useEffect(() => {
    if (first.current) return;
    if (selectedTourId) setOverlay('tour');
    else if (s.activeOverlay === 'tour' && !mapStore().selectedOutingKey) setOverlay(null);
  }, [selectedTourId]);
  useEffect(() => {
    if (first.current) return;
    if (selectedOutingKey) setOverlay('outing');
    else if (s.activeOverlay === 'outing' && !mapStore().selectedTourId) setOverlay(null);
  }, [selectedOutingKey]);
  // Close the overview when its outing dissolves; deselect a tour a refetch removed.
  useEffect(() => {
    if (selectedOutingKey && selectedOutingSegments.length === 0) mapStore().selectOuting(null);
  }, [selectedOutingSegments.length, selectedOutingKey]);
  // The friend whose tour is open last render, if it was one (not the user's own tour, and not
  // none). When that tour leaves the store with the selection still set, a friend took it away
  // (removed or blocked the user): the sheet closes, and the map says why. Closing it or deleting
  // their own tour clears the selection first, so neither reaches the notice.
  const openFriendTourId = useRef<string | null>(null);
  useEffect(() => {
    if (selectedTour) {
      openFriendTourId.current = friendTours.some((x) => x.id === selectedTour.id)
        ? selectedTour.id
        : null;
      return;
    }
    if (selectedTourId === null) return;
    const takenAway = openFriendTourId.current === selectedTourId;
    openFriendTourId.current = null;
    mapStore().selectTour(null);
    if (takenAway) showNotice(t('tours.infoSheet.gone'), true);
  }, [selectedTour, selectedTourId, friendTours]);
  useEffect(() => {
    if (s.sheetMounted && s.pendingFlyTo) void flyToSelectedTour();
  }, [s.sheetMounted]);
  useEffect(() => {
    if (selectedTourId || selectedOutingKey) void flyToSelectedTour();
  }, [selectedTourId, selectedOutingKey]);
  useEffect(() => {
    const map = s.map;
    if (!map) return;
    const update = () => (s.mapBearing = map.getBearing());
    map.on('rotate', update);
    map.on('rotateend', update);
    update();
    return () => {
      map.off('rotate', update);
      map.off('rotateend', update);
    };
  }, [s.map]);
  // Frame what the trail card highlights beside the sheet or drawer, when it isn't fully visible;
  // a route chosen from the list is always framed, to fill that area.
  useEffect(() => {
    if (!trailCard) return;
    void (async () => {
      await nextTick();
      if (!isDesktop) await frames();
      const card = mapStore().trailCard;
      const map = s.map;
      if (!card || !map) return;
      const bounds = new LngLatBounds();
      for (const trail of card.candidates)
        if (!card.selectedId || trail.id === card.selectedId)
          trail.lines.forEach((line) => line.forEach((p) => bounds.extend(p)));
      const covered = latest.current.mapCovered;
      const chosenFromList = !!card.selectedId && card.candidates.length > 1;
      if (bounds.isEmpty()) return;
      if (chosenFromList) frameBounds(map, bounds, covered, { maxZoom: ROUTE_ZOOM });
      else if (!isBoundsVisible(map, bounds, covered)) frameBounds(map, bounds, covered);
    })();
  }, [trailCard?.candidates, trailCard?.selectedId]);

  /**
   * The route step or drawing open over a new tour (`edit` false) or an edited tour's form, once
   * its work changed, for a reload to reopen it there (#40).
   */
  function keptStep(edit: boolean): KeptStep | null {
    const { plan, drawing, drawnFrom, resumed } = stepLive.current;
    const planner = s.planner;
    if (planner && !!planner.edit === edit) {
      const work = plan ?? planner.resume;
      const active = stepLive.current.active ?? planner.step;
      return work ? { at: 'plan', planner, plan: work, following: s.followWays, active } : null;
    }
    if (!mapStore().isDrawingTrack || s.isPickingForEdit !== edit || !drawing) return null;
    return resumed || JSON.stringify(drawing.points) !== drawnFrom ? { at: 'draw', drawing } : null;
  }

  /** A step a reload interrupted (#40), open again on its work. */
  async function resumeStep(step: KeptStep, edit: boolean) {
    // An edited tour's form shows its points on the map first: the step goes over them, as it
    // does from the form (opened at once, the form's points replaced the step's).
    if (edit) await nextTick();
    if (step.at === 'draw') {
      handleDrawTrack(step.drawing, edit);
      stepLive.current.resumed = true;
      return;
    }
    if (edit) {
      const m = mapStore();
      s.previewsBefore = {
        goal: m.previewGoal,
        start: m.previewStart,
        end: m.previewEnd,
        track: m.previewTrack,
      };
    }
    // A name still being looked up when the page went stays unknown, not loading for ever.
    const settled = (p: PlannedPoint | null) => p && { ...p, loading: false };
    const { start, goal, end } = step.plan.points;
    openPlanner({
      ...step.planner,
      step: step.active ?? step.planner.step,
      resume: {
        ...step.plan,
        points: { start: settled(start), goal: settled(goal), end: settled(end) },
      },
    });
    s.followWays = step.following;
  }

  // A tour being created, every day of it, kept for a reload before Save (#40), and the route
  // step or drawing open over it. The forms keep their own uploads; a picked file not yet
  // uploaded is not kept.
  function keptCreation(): KeptCreation | null {
    const step = keptStep(false);
    return (s.activeOverlay === 'tour-creation' && s.stages.length) || step
      ? {
          stages: s.stages.map((stage, i) => ({
            goal: stage.goal,
            draft: creationRef.current?.snapshotOf(i) ?? stage.seed,
            drawing: creationRef.current?.routeOf(i)?.drawing ?? stage.drawnTrack,
          })),
          active: s.activeStage,
          segmentAnchorId: s.segmentAnchorId,
          splitAnchor: s.splitAnchor,
          dayOffset: s.dayOffset,
          dayCount: s.dayCount,
          step,
        }
      : null;
  }
  useKeptDraft('tour-create', keptCreation);

  /** After a reload (#40): the form the page was left on opens again with what it held. */
  function reopenKeptDraft(kept: KeptDraft) {
    if (kept.kind === 'tour-create') {
      const creation = kept.value as KeptCreation;
      const step = creation.step ?? null;
      if (!creation.stages.length && !step) return;
      s.stages = creation.stages.map((stage) => ({
        key: crypto.randomUUID(),
        goal: stage.goal,
        seed: stage.draft && reviveDraftDates(stage.draft),
        picks: null,
        drawnTrack: stage.drawing,
      }));
      s.activeStage = Math.min(creation.active, s.stages.length - 1);
      s.segmentAnchorId = creation.segmentAnchorId;
      s.splitAnchor = creation.splitAnchor;
      s.dayOffset = creation.dayOffset;
      s.dayCount = creation.dayCount;
      s.creationRestored = true;
      // A new tour's first route step has no form yet: the step alone opens. The step frames its
      // route; the form alone frames the draft, as coming from the step (O-6).
      if (s.stages.length) openOverlay('tour-creation');
      if (step) void resumeStep(step, false);
      else {
        const kept = creation.stages[s.activeStage];
        const at = (p: { lng: number; lat: number } | null | undefined): LngLat[] =>
          p ? [[p.lng, p.lat]] : [];
        void frameDraft([
          ...at(kept?.draft?.startPoint),
          ...at(kept?.draft?.endPoint),
          ...(kept?.drawing?.points ?? []),
          ...(kept?.drawing?.legs.flat() ?? []),
        ]);
      }
      return;
    }
    // The rest pick their values up as they open (`claimRestored`).
    handOver(kept);
    const value = kept.value as { tourId?: string; contactId?: string };
    if (kept.kind === 'tour-edit' && value.tourId) mapStore().selectTour(value.tourId);
    else if (kept.kind === 'contact-edit' && value.contactId) handleEditContact(value.contactId);
    else if (kept.kind === 'contact-new') openOverlay('contacts');
    else if (kept.kind === 'profile') openOverlay('profile');
    else handOver(null);
  }

  // Mounted: the guided tour's welcome (gated on the profile alone, so it shows at once), the
  // calendar notice, the data, then a one-shot handoff from the calendar route. Signed in after
  // "Forgot password?" (the code page's held link, #79): Profile's password section first.
  useEffect(() => {
    first.current = false;
    if (takeLink() === '/password') {
      s.profileSection = 'password';
      openOverlay('profile');
    }
    // A form left by a reload (#40) is what the user came back to: no tour or notice over it.
    const userId = useAuthStore.getState().user?.id;
    const kept = userId ? takeKeptDraft(userId) : null;
    // A new contact or the profile needs no data: reopened now, before the place in the address
    // (a reload keeps /contacts, /profile) opens the same sheet without the draft handed over.
    const now = kept?.kind === 'contact-new' || kept?.kind === 'profile';
    if (now) reopenKeptDraft(kept);
    void (async () => {
      const profileStore = useUserProfileStore.getState();
      if (!profileStore.profile) await profileStore.loadProfile();
      if (!kept) {
        onboardingTour.maybeStartTour();
        maybeShowCalendarFeatureNotice();
      }
      await Promise.all([
        useToursStore.getState().loadTours(),
        useContactsStore.getState().loadContacts(),
        useTourSuggestionsStore.getState().load(),
        useInboxStore.getState().load(),
      ]);
      const intent = mapStore().consumePendingIntent();
      if (kept) {
        if (!now) reopenKeptDraft(kept);
      } else if (intent?.openTours) setOverlay('tours');
      else if (intent?.selectTourId) {
        s.tourDetailOrigin = intent.origin ?? null;
        s.tourDetailOriginDay = intent.originDay ?? null;
        mapStore().selectTour(intent.selectTourId);
      }
    })();
  }, []);

  // --- Render ------------------------------------------------------------------------------------
  const sheetHosts = useRef(0);
  // Stable: a new callback each render makes React detach and re-attach it on every commit, and
  // the toggling state re-renders forever. Counted, so a tour → outing swap (old detaches, new
  // attaches in one commit) stays mounted.
  const sheetRef = useRef((node: HTMLDivElement | null) => {
    sheetHosts.current += node ? 1 : -1;
    queueMicrotask(() => (s.sheetMounted = sheetHosts.current > 0));
  }).current;
  const overlay = s.activeOverlay;
  let sheet: React.ReactElement | null = null;
  if (selectedTour && overlay === 'tour')
    sheet = (
      <div key="tour" ref={sheetRef} className="sheet-host">
        <TourInfoSheet
          tour={selectedTour}
          editPicks={s.editPicks}
          showBack={s.tourDetailOrigin !== null}
          backText={s.tourDetailOrigin === 'outing' ? t('tours.outing.backToOuting') : undefined}
          editDrawnTrack={s.editDrawnTrack}
          onClose={closeOverlay}
          onBack={handleTourInfoBack}
          onEditRoute={handleEditRoute}
          onTrackChange={(line) => mapStore().setPreviewTrack(line)}
          onPointConsumed={handlePointConsumed}
          onEditModeChange={(editing) => void handleEditModeChange(editing)}
          onEditContact={handleEditContact}
          onTourTypesChange={(types, legs) => mapStore().setPreviewTourTypes(types, legs)}
          onStartPointChange={(p) =>
            mapStore().setPreviewStart(draftIfChanged(p, selectedTour.startPoint ?? null))
          }
          onEndPointChange={(p) =>
            mapStore().setPreviewEnd(draftIfChanged(p, selectedTour.endPoint ?? null))
          }
          onOpenOuting={handleInfoSheetOpenOuting}
          onAddSegment={handleAddSegment}
          onSplitDays={handleSplitTour}
          keptStep={() => keptStep(true)}
          onResumeStep={(step) => void resumeStep(step as KeptStep, true)}
        />
      </div>
    );
  else if (selectedOutingKey && overlay === 'outing')
    sheet = (
      <div key="outing" ref={sheetRef} className="sheet-host">
        <OutingOverviewSheet
          outingKey={selectedOutingKey}
          showBack={s.outingOrigin === 'list'}
          onClose={closeOverlay}
          onBack={handleOutingBack}
          onOpenSegment={handleOpenSegment}
          onAddSegmentNew={handleAddSegment}
        />
      </div>
    );
  else if (overlay === 'feedback')
    sheet = (
      <div key="feedback" className="place-host">
        <PlaceSurface.Provider value>
          <FeedbackSheet
            onClose={() => openOverlay('profile')}
            onBack={() => openOverlay('profile')}
          />
        </PlaceSurface.Provider>
      </div>
    );
  else if (overlay === 'profile')
    sheet = (
      <div key="profile" className="place-host">
        <PlaceSurface.Provider value>
          <UserProfileSheet
            initialSection={s.profileSection}
            onClose={closeOverlay}
            onOpenInbox={() => openOverlay('inbox')}
            onOpenFeedback={() => openOverlay('feedback')}
          />
        </PlaceSurface.Provider>
      </div>
    );
  else if (overlay === 'contacts')
    sheet = (
      <div key="contacts" className="place-host">
        <PlaceSurface.Provider value>
          <ContactsListSheet
            initialContactId={s.editContactId}
            demoContacts={tourRunning ? demoContacts(tk) : null}
            onClose={handleContactsClose}
            onOpenFriendRequests={handleOpenFriendRequests}
            onShowFriendTours={handleShowFriendTours}
          />
        </PlaceSurface.Provider>
      </div>
    );
  else if (overlay === 'friend-requests')
    sheet = (
      <div key="friend-requests" className="place-host">
        <PlaceSurface.Provider value>
          <FriendRequestsSheet
            onClose={() => openOverlay('contacts')}
            onBack={() => openOverlay('contacts')}
          />
        </PlaceSurface.Provider>
      </div>
    );
  else if (overlay === 'inbox')
    sheet = (
      <div key="inbox" className="place-host">
        <PlaceSurface.Provider value>
          <InboxOverlay
            onClose={() => openOverlay('profile')}
            onBack={() => openOverlay('profile')}
            onOpen={openInboxEntry}
            onOpenSettings={openNotificationSettings}
          />
        </PlaceSurface.Provider>
      </div>
    );
  else if (overlay === 'map-sheet')
    sheet = (
      <div key="map-sheet" className="sheet-host">
        <MapSheet
          onClose={closeOverlay}
          onOpenLegend={() => openOverlay('legend')}
          onOpenOffline={() => {
            s.offlineFromSheet = true;
            openOverlay('offline-manage');
          }}
        />
      </div>
    );
  else if (overlay === 'legend')
    sheet = (
      <div key="legend" className="sheet-host">
        <MapLegendSheet onClose={closeOverlay} onBack={() => openOverlay('map-sheet')} />
      </div>
    );
  else if (overlay === 'place-search')
    sheet = (
      <div key="place-search" className="sheet-host">
        <PlaceSearch map={s.map} onClose={closeOverlay} />
      </div>
    );
  else if (overlay === 'tours')
    sheet = (
      <div key="tours" className="sheet-host">
        <TourListSheet
          demoTour={tourRunning ? demoTour(tk) : null}
          recommendation={s.recommendation}
          onClose={closeOverlay}
          onSelectTour={handleTourSelectedFromList}
          onSelectOuting={(key) => openOuting(key, 'list')}
          onAddTour={startNewTour}
        />
      </div>
    );
  else if (overlay === 'offline-manage')
    sheet = (
      <div key="offline-manage" className="sheet-host">
        <OfflineManageSheet
          onClose={closeOverlay}
          onBack={s.offlineFromSheet ? () => openOverlay('map-sheet') : undefined}
          onStartDraw={handleStartDrawRegion}
          onDownloadWhole={handleDownloadWhole}
        />
      </div>
    );
  else if (overlay === 'offline-download' && s.offlineBbox)
    sheet = (
      <div key="offline-download" className="sheet-host">
        <OfflineDownloadSheet
          bbox={s.offlineBbox}
          onClose={handleOfflineDownloadDone}
          onDone={handleOfflineDownloadDone}
        />
      </div>
    );
  else if (overlay === 'trail-info' && trailCard)
    sheet = (
      <div key="trail-info" className="sheet-host">
        <TrailCard
          onClose={handleTrailCardClose}
          onPlan={(trail) => void handlePlanFromRoute(trail)}
        />
      </div>
    );
  else if (overlay === 'tour-creation' && s.stages.length > 0)
    sheet = (
      <div key="tour-creation" className="sheet-host">
        <TourCreationDialog
          ref={creationRef}
          stages={s.stages}
          active={s.activeStage}
          title={creationTitle}
          dayOffset={s.dayOffset}
          dayCount={s.dayCount}
          onConfirm={(payloads) => void handleTourCreated(payloads)}
          onClose={closeOverlay}
          onSelect={(i) => (s.activeStage = i)}
          onRemove={handleRemoveStage}
          onEditRoute={() => planSavedStage(s.activeStage, 'goal', s.activeStage)}
          onNextDay={handleNextDay}
          onStageChange={handleStageChange}
          onHandoverMoved={(i, p) => void handleHandoverMoved(i, p)}
          restored={s.creationRestored}
          failed={s.creationFailed}
          onDismissFailed={() => (s.creationFailed = false)}
        />
      </div>
    );

  return (
    <div className={c('map-page', { 'map-page--tour-locked': tourRunning || tourWelcome })}>
      {/* Portaled to <body>: the guided tour's overlay lives there, the banner stays above it. */}
      {createPortal(
        <Transition name="tour-slide" cls={tourSlideCls}>
          {tourRunning && (
            <OnboardingTourBanner
              title={onboardingTour.currentTitle}
              current={onboardingTour.currentIndex + 1}
              total={onboardingTour.totalSteps}
              canBack={onboardingTour.currentIndex > 0}
              busy={onboardingTour.isStaging}
              onBack={() => onboardingTour.back()}
              onNext={() => onboardingTour.next()}
              onFinish={() => onboardingTour.finish()}
            />
          )}
        </Transition>,
        document.body,
      )}
      {createPortal(
        <Transition name="welcome" cls={welcomeCls}>
          {tourWelcome && (
            <OnboardingWelcome
              onStart={() => onboardingTour.startFromWelcome()}
              onSkip={() => {
                // Put off in this browser: not offered again at the next visit (#38 review).
                useUserProfileStore.getState().skipTourAtSignIn();
                onboardingTour.skipWelcome();
              }}
              onDismiss={() => onboardingTour.dismissWelcome()}
            />
          )}
        </Transition>,
        document.body,
      )}
      {s.showCalendarFeatureNotice &&
        createPortal(
          <DialogWindow
            title={t('calendar.featureNotice.title')}
            onClose={dismissCalendarFeatureNotice}
          >
            <div className={c('calendar-feature-notice')}>
              <p>{t('calendar.featureNotice.body')}</p>
              <BaseButton size="md" onClick={dismissCalendarFeatureNotice}>
                {t('calendar.featureNotice.cta')}
              </BaseButton>
            </div>
          </DialogWindow>,
          document.body,
        )}

      <ErrorSnackbar
        message={inboxSnackbar.snackbar.message}
        visible={inboxSnackbar.snackbar.visible}
        onDismiss={inboxSnackbar.dismiss}
      />
      <ErrorSnackbar
        message={notice.snackbar.message}
        visible={notice.snackbar.visible}
        info={s.noticeInfo}
        onDismiss={notice.dismiss}
      />

      <TourenbuddyMap
        covered={mapCovered}
        listedTourIds={mapListedTourIds}
        onTourClicked={handleTourClicked}
        onMapBackgroundClick={(tap) => void handleMapBackgroundClick(tap)}
        onMap={(map) => {
          s.map = map;
          s.mapStyled = false;
          map?.once('load', () => (s.mapStyled = true));
        }}
      />

      <MapActionOverlay
        bearing={s.mapBearing}
        visible={barState.visible && !isDrawingRegion && (isDesktop || overlay === null)}
        onOpenSearch={() => openOverlay('place-search')}
        onOpenMapSheet={() => openOverlay('map-sheet')}
        onResetBearing={handleResetBearing}
        locate={{ ...myLocation, onPress: myLocation.press }}
      >
        <TourActionBar
          // A phone's place covers the map: no capsule under it, nor toasts lifted over it.
          visible={barState.visible && !isDrawingRegion && (isDesktop || !placeOpen)}
          toursDisabled={barState.toursAction === 'dismiss'}
          addTourDisabled={
            barState.addTourAction === 'dismiss' || barState.addTourAction === 'disabled'
          }
          addTourTooltip={isAuthenticated ? undefined : t('map.overlay.signInToAddToursTooltip')}
          dismissMode={barState.toursAction === 'dismiss'}
          onTours={handleBarTours}
          onAddTour={handleBarAddTour}
        />
      </MapActionOverlay>

      {s.planner && s.map && s.mapStyled && (
        <RoutePlanner
          key={s.plannerRun}
          follow={s.followWays}
          onFollowChange={(v) => (s.followWays = v)}
          compact={s.plannerCompact}
          onCompactChange={(v) => (s.plannerCompact = v)}
          map={s.map}
          initial={s.planner.resume?.points ?? s.planner.initial}
          step={s.planner.step}
          title={s.planner.edit ? t('map.plan.editTitle') : plannerTitle}
          doneLabel={
            s.planner.edit || s.planner.stage < s.stages.length
              ? t('map.plan.done')
              : t('map.plan.continue')
          }
          routeHit={plannerRouteHit}
          hint={routesTappableInPick ? t('tours.picker.routeHint') : undefined}
          covered={mapCovered}
          track={s.planner.resume ? s.planner.resume.track : s.planner.track}
          fixedLine={s.planner.fixedLine}
          tourTypes={
            s.planner.edit ? (previewTourTypes ?? selectedTour?.tourTypes ?? []) : plannerTourTypes
          }
          legs={
            s.planner.edit ? (previewTourTypes ? previewLegs : selectedTour?.legs) : plannerLegs
          }
          days={s.planner.edit ? [] : plannerDays}
          day={s.planner.stage}
          canAddDay={!s.planner.edit && s.planner.stage >= s.stages.length - 1}
          back={s.planner.edit || s.stages.length > 0}
          onChange={(points) =>
            s.planner?.edit ? showPlanned(points) : (s.plannerPoints = points)
          }
          onPlan={(plan, active) => {
            stepLive.current.plan = plan;
            stepLive.current.active = active;
            keepSoon();
          }}
          onLine={(line) =>
            s.planner?.edit ? mapStore().setPreviewTrack(line ?? []) : (s.plannerLine = line)
          }
          onDone={handlePlannerDone}
          onNextDay={handlePlannerNextDay}
          onSelectDay={(i, plan) => void handlePlannerSelectDay(i, plan)}
          onCancel={handlePlannerCancel}
        />
      )}

      {isDrawingTrack && s.map && s.mapStyled && (
        <TrackDrawer
          map={s.map}
          seed={s.trackSeed}
          tourTypes={previewTourTypes ?? []}
          legs={previewLegs}
          goal={
            (s.isPickingForEdit
              ? (previewGoal ?? selectedTour?.goal)
              : s.stages[s.activeStage]?.goal) ?? null
          }
          onDone={handleTrackDrawn}
          onCancel={handleTrackCancelled}
          onLive={(live) => {
            const kept = stepLive.current;
            kept.drawing = live;
            kept.drawnFrom ??= JSON.stringify(live.points);
            keepSoon();
            if (s.isPickingForEdit) showDrawnEnds(live);
            else s.drawingLive = live;
          }}
        />
      )}

      {isDrawingRegion && (
        <OfflineRegionDraw
          map={s.map}
          onConfirm={handleRegionDrawn}
          onCancel={handleRegionDrawCancel}
        />
      )}

      {/* Read-only outline of the confirmed extent while the download sheet is open. */}
      {s.offlineBbox && overlay === 'offline-download' && (
        <OfflineRegionOutline map={s.map} bbox={s.offlineBbox} />
      )}

      {/* One sheet at a time; the leaving one goes before the next comes (out-in). */}
      <Transition name={s.sheetTransition} cls={c}>
        {sheet}
      </Transition>
    </div>
  );
}

/** For children that only need the map instance's ref shape. */
export type MapRef = RefObject<MapLibreMap | null>;
