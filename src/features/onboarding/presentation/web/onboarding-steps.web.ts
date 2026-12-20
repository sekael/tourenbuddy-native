// Ported from the PWA's features/onboarding/presentation/onboarding-steps.ts (port-pwa-web): MapLibre GL JS on the web.
import type { Popover } from 'driver.js';

/**
 * Declarative descriptors for the onboarding spotlight tour.
 *
 * Each step names the *surface* that must be staged (opened) before its target
 * can be highlighted, plus the `data-tour` selector of the element to spotlight
 * and the i18n keys for its copy. `map-page.vue` maps each surface to the
 * concrete open/close calls (it owns `activeOverlay` and the speed-dial refs);
 * the tour composable only knows surfaces, not how to open them.
 *
 * Targets are stable containers that exist even for a brand-new user (empty
 * lists), so steps don't silently skip on a fresh account.
 */

/**
 * The on-screen surface a step's target lives in. Map-tour and calendar-tour
 * each handle only their own subset in their `stage` function; the union is
 * shared because both reuse the same `OnboardingStep` shape + tour composable.
 */
export type TourSurface =
  | 'profile' // user profile sheet
  | 'contacts' // contacts list sheet
  | 'friend-requests' // friend-requests sheet
  | 'tours' // My Tours list sheet (own / friends tabs)
  | 'tour-bar' // always-visible bottom tour action bar
  | 'map-layers-panel' // the map sheet's layers (base map + trail overlays), polish-web
  | 'map-sheet' // the map sheet, its rows (legend, offline maps)
  | 'today-nav' // calendar: the planned/calendar nav tab (tap-again jumps to today)
  | 'availability' // calendar: availability edit FAB (planned view)
  | 'day-chips' // calendar: the today cell's demo tour/friend chips (planned view)
  | 'seasons'; // calendar: the seasonal overview (seasons view)

export interface OnboardingStep {
  /** Surface to stage before highlighting. */
  surface: TourSurface;
  /** CSS selector for the spotlight target (a stable `data-tour` anchor). */
  target: string;
  /** i18n key for the popover title. */
  titleKey: string;
  /** i18n key for the popover body. */
  bodyKey: string;
  /** i18n key for the short banner label (distinct from the popover title). */
  labelKey: string;
  /**
   * Optional popover placement override (defaults to `bottom` / `center`).
   * The top banner is pinned above every target, so `bottom` is the safe
   * default. Steps whose target sits low in a tall surface (e.g. the
   * notification toggles deep in the profile dialog) override to `top` so the
   * popover never spills past the screen bottom — where driver.js would
   * otherwise flip it up and collide it with the banner.
   */
  side?: Popover['side'];
  align?: Popover['align'];
  /**
   * How the target is scrolled into view before highlighting (defaults to
   * `start` / `nearest`). A target inside a scroll container whose top is pinned
   * under the fixed tour banner (e.g. the calendar's today row / seasons bar on
   * mobile) overrides to `center` so the spotlight cutout clears the banner.
   */
  scrollBlock?: ScrollLogicalPosition;
  scrollInline?: ScrollLogicalPosition;
}

/**
 * The onboarding steps, in presentation order. Grouped by surface — map,
 * you (profile), people (contacts), tours — so consecutive steps on the same
 * surface only glide the spotlight instead of re-driving the navigation.
 * Ends on the calendar entry: completing the tour hands off to /calendar.
 */
export const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    // Open with the core action. Nothing to navigate, so the tour starts calm.
    surface: 'tour-bar',
    target: '[data-tour="add-tour"]',
    titleKey: 'onboarding.tour.addLocation.title',
    bodyKey: 'onboarding.tour.addLocation.body',
    labelKey: 'onboarding.tour.labels.addLocation',
    // The action bar is pinned to the viewport bottom: there's no room for the
    // default `bottom` placement, so driver.js would flip the popover up.
    side: 'top',
  },
  {
    surface: 'map-layers-panel',
    target: '[data-tour="map-layers"]',
    titleKey: 'onboarding.tour.mapLayers.title',
    bodyKey: 'onboarding.tour.mapLayers.body',
    labelKey: 'onboarding.tour.labels.mapLayers',
  },
  {
    // The map sheet's rows, the legend and the offline maps (not the manage sheet behind them): the
    // sheet stays open from the map layers step, the spotlight glides down to them, and the
    // popover above leaves both in view (polish-web D9).
    surface: 'map-sheet',
    target: '[data-tour="map-sheet-rows"]',
    titleKey: 'onboarding.tour.offlineMap.title',
    bodyKey: 'onboarding.tour.offlineMap.body',
    labelKey: 'onboarding.tour.labels.offlineMap',
    side: 'top',
  },
  {
    // The inbox lives in Profile, as in the app: its row there (polish-web D9).
    surface: 'profile',
    target: '[data-tour="profile-inbox"]',
    titleKey: 'onboarding.tour.inbox.title',
    bodyKey: 'onboarding.tour.inbox.body',
    labelKey: 'onboarding.tour.labels.inbox',
  },
  {
    surface: 'profile',
    target: '[data-tour="phone-verification"]',
    titleKey: 'onboarding.tour.phone.title',
    bodyKey: 'onboarding.tour.phone.body',
    labelKey: 'onboarding.tour.labels.phone',
  },
  {
    surface: 'profile',
    target: '[data-tour="notifications"]',
    titleKey: 'onboarding.tour.notifications.title',
    bodyKey: 'onboarding.tour.notifications.body',
    labelKey: 'onboarding.tour.labels.notifications',
    // The Notifications row sits in the lower half of the profile sheet; place
    // the popover above it so it can't overflow the screen bottom (and get
    // flipped into the banner). It lands over the sheet's upper area, clear of
    // the pinned banner.
    side: 'top',
  },
  {
    surface: 'profile',
    target: '[data-tour="calendar-sync"]',
    titleKey: 'onboarding.tour.calendarSync.title',
    bodyKey: 'onboarding.tour.calendarSync.body',
    labelKey: 'onboarding.tour.labels.calendarSync',
    // Right below Notifications — same reasoning, popover above.
    side: 'top',
  },
  {
    // Where to go (#88, O-11): the overview lives above My Tours, which a new user's list doesn't
    // show yet; the profile's row is always there, and the step tells the whole of it. The row
    // sits at the profile's top, so its popover goes below it (no room above, under the banner).
    surface: 'profile',
    target: '[data-tour="recommendations"]',
    titleKey: 'onboarding.tour.recommendations.title',
    bodyKey: 'onboarding.tour.recommendations.body',
    labelKey: 'onboarding.tour.labels.recommendations',
  },
  {
    surface: 'contacts',
    target: '[data-tour="add-contact"]',
    titleKey: 'onboarding.tour.addContact.title',
    bodyKey: 'onboarding.tour.addContact.body',
    labelKey: 'onboarding.tour.labels.addContact',
  },
  {
    surface: 'friend-requests',
    target: '[data-tour="friend-requests"]',
    titleKey: 'onboarding.tour.friendRequests.title',
    bodyKey: 'onboarding.tour.friendRequests.body',
    labelKey: 'onboarding.tour.labels.friendRequests',
  },
  {
    surface: 'tours',
    target: '[data-tour="tours"]',
    titleKey: 'onboarding.tour.tours.title',
    bodyKey: 'onboarding.tour.tours.body',
    labelKey: 'onboarding.tour.labels.tours',
  },
  {
    // Final step: point at Calendar in the navigation (teaching where the calendar lives; the My
    // Tours sheet lost its own calendar button, polish-web D10). The sheet closes so the phone's bar
    // shows. No navigation here — the hand-off to /calendar happens on tour completion.
    surface: 'tour-bar',
    target: '[data-tour="nav-calendar"]',
    titleKey: 'onboarding.tour.openCalendar.title',
    bodyKey: 'onboarding.tour.openCalendar.body',
    labelKey: 'onboarding.tour.labels.openCalendar',
  },
];
