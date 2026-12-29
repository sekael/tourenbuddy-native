import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import { storeOpenDrafts } from '@/core/drafts/drafts';
import { draftStorage } from '@/core/drafts/storage';
import { getCached, putCached } from '@/core/offline/entity-cache';
import type { LocationResult } from '@/features/map/data/services/swisstopo-search-service';
import type { LngLat } from '@/features/map/domain/entities/trail';
import type { PlannedPoint, RoutePoints } from '@/features/map/domain/route-plan';
import { useMapStore } from '@/features/map/presentation/stores/map-store';
import {
  emptyDraft,
  useTourDraftStore,
} from '@/features/tours/presentation/stores/tour-draft-store';

import { asRead } from '../../../support/as-read';
import { signIn } from '../../../support/auth';
import { routes as appRoutes } from '../../../app/routes';

// The terrain profile is a network call: none here, the numbers stay unknown.
jest.mock('@/features/tours/data/services/swisstopo-profile-service', () => ({
  ...jest.requireActual('@/features/tours/data/services/swisstopo-profile-service'),
  getTrackProfile: jest.fn().mockResolvedValue(null),
}));

// The search's results as a test sets them; taking one empties them, as the real search does.
const mockResults: { current: LocationResult[] } = { current: [] };
jest.mock('@/features/map/presentation/use-location-search', () => {
  const { useState } = jest.requireActual<typeof import('react')>('react');
  return {
    ...jest.requireActual('@/features/map/presentation/use-location-search'),
    useLocationSearch: () => {
      const [results, setResults] = useState(() => mockResults.current);
      return { query: '', setQuery: () => {}, results, failed: false, take: () => setResults([]) };
    },
  };
});

const routes = { ...appRoutes, '(tabs)/_layout': Slot };

// Valley A up past X to the summit B, down past Y to C.
const A: LngLat = [7.8, 46.5];
const X: LngLat = [7.805, 46.51];
const B: LngLat = [7.81, 46.52];
const Y: LngLat = [7.815, 46.51];
const C: LngLat = [7.82, 46.5];

const point = ([lng, lat]: LngLat, name: string): PlannedPoint => ({
  location: { lng, lat },
  name,
  elevation: null,
  loading: false,
});

/** A planned route back on the map from the form, its track along the trails waiting there. */
function planned(points: RoutePoints, backSame = false) {
  useTourDraftStore.setState({
    mode: 'edit',
    // Done returns to the form, which keys its errors by the draft.
    draftId: 'draft-1',
    draft: { ...emptyDraft(), tourTypes: ['hiking'] } as never,
    goal: points.goal?.location ?? null,
    route: { points, track: null, backSame },
    track: { text: '', label: '', line: [A, X, B, Y, C], drawing: null },
  });
}

type Node = ReturnType<typeof screen.container.queryAll>[number];

/** The SwiftUI list row titled `title` (a button around its texts), or null. */
function row(title: string): Node | null {
  let node: Node | null =
    screen.container.queryAll(
      (n) => asRead((n.props as { text?: string }).text ?? '') === title,
    )[0] ?? null;
  while (node && !(node.props as { onButtonPress?: unknown }).onButtonPress) node = node.parent;
  return node;
}

/** Some text in the sheet, the SwiftUI rows' and the card's too, contains `part`. */
const shows = (part: string) =>
  screen.container.queryAll((n) => {
    const text = (n.props as { text?: unknown }).text;
    return typeof text === 'string' && asRead(text).includes(part);
  }).length > 0 || screen.queryAllByText(part, { exact: false }).length > 0;

/** The route as the map shows it: its points and the legs between them. */
const shown = () => {
  const handles = useMapStore.getState().editHandles;
  return { points: handles?.points.map(({ at, kind }) => ({ at, kind })), legs: handles?.legs };
};

beforeEach(() => {
  signIn();
  mockResults.current = [];
  useMapStore.setState({ camera: null, cameraHeld: false });
});

describe('plan sheet: reverse direction', () => {
  it('should run the route the other way along the same path, and undo it', async () => {
    planned({ start: point(A, 'Valley'), goal: point(B, 'Summit'), end: point(C, 'Village') });
    await renderRouter(routes, { initialUrl: '/plan?back=1' });
    await waitFor(() =>
      expect(shown().legs).toEqual([
        [A, X, B],
        [B, Y, C],
      ]),
    );

    // Beside undo, redo and delete in the sheet's header.
    await fireEvent.press(screen.getByRole('button', { name: 'Reverse direction' }));

    await waitFor(() =>
      expect(shown()).toEqual({
        points: [
          { at: C, kind: 'start' },
          { at: B, kind: 'goal' },
          { at: A, kind: 'end' },
        ],
        // The same path, turned around: nothing routed anew.
        legs: [
          [C, Y, B],
          [B, X, A],
        ],
      }),
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));

    await waitFor(() =>
      expect(shown()).toEqual({
        points: [
          { at: A, kind: 'start' },
          { at: B, kind: 'goal' },
          { at: C, kind: 'end' },
        ],
        legs: [
          [A, X, B],
          [B, Y, C],
        ],
      }),
    );
  });

  it('should not offer it for a round trip: there and back the same way reads the same reversed', async () => {
    planned({ start: point(A, 'Valley'), goal: point(B, 'Summit'), end: null }, true);
    await renderRouter(routes, { initialUrl: '/plan?back=1' });
    await waitFor(() => expect(shown().points).toHaveLength(3));

    expect(screen.queryByRole('button', { name: 'Reverse direction' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
  });
});

describe('plan sheet: pulling a leg', () => {
  it('should keep the handles the drag started from until the new point lands', async () => {
    planned({ start: point(A, 'Valley'), goal: point(B, 'Summit'), end: point(C, 'Village') });
    await renderRouter(routes, { initialUrl: '/plan?back=1' });
    await waitFor(() => expect(shown().legs).toHaveLength(2));
    await act(async () => useMapStore.getState().editHandles!.pick({ leg: 0 }));
    await waitFor(() => expect(useMapStore.getState().editHandles?.picked).toEqual({ leg: 0 }));
    // The map runs the dragged line through the finger while these are the handles it started
    // from: any other published before the point lands shows the old line for a moment.
    const published: { points: unknown[] }[] = [];
    const stop = useMapStore.subscribe(
      (s, prev) => s.editHandles !== prev.editHandles && published.push(s.editHandles!),
    );

    await act(async () => useMapStore.getState().editHandles!.pull(0, [7.79, 46.51]));

    await waitFor(() => expect(shown().points).toHaveLength(4));
    expect(published.every((handles) => handles.points.length === 4)).toBe(true);
    expect(useMapStore.getState().editHandles?.picked).toEqual({ point: 1 });
    stop();
  });
});

describe('plan sheet: skip', () => {
  it('should not offer Skip once goal and end are set: there is no step to go on to', async () => {
    planned({ start: null, goal: point(B, 'Summit'), end: point(C, 'Village') });
    await renderRouter(routes, { initialUrl: '/plan?back=1' });

    await fireEvent.press(screen.getByRole('button', { name: 'Start: Optional' }));

    // The start is the row the next tap sets, yet nothing comes after it to skip to.
    await waitFor(() => expect(shows('Where do you set off')).toBe(true));
    expect(row('Skip')).toBeNull();
  });

  it('should skip an unset start to the goal', async () => {
    planned({ start: null, goal: null, end: null });
    await renderRouter(routes, { initialUrl: '/plan?back=1' });

    await fireEvent(row('Skip')!, 'buttonPress');

    await waitFor(() => expect(row('Skip')).toBeNull());
  });
});

describe('plan sheet: save GPX track', () => {
  /** The "Save GPX track" switch (a SwiftUI Toggle, inert under Jest). */
  const toggle = () =>
    screen.container.queryAll(
      (n) => typeof (n.props as { onIsOnChange?: unknown }).onIsOnChange === 'function',
    )[0]!;
  async function done() {
    let node: Node | null =
      screen.container.queryAll((n) => (n.props as { label?: string }).label === 'Done')[0] ?? null;
    while (node && !(node.props as { onButtonPress?: unknown }).onButtonPress) node = node.parent;
    await fireEvent(node!, 'buttonPress');
  }

  it('should take an uploaded track away when switched off', async () => {
    planned({ start: point(A, 'Valley'), goal: point(B, 'Summit'), end: point(C, 'Village') });
    useTourDraftStore.setState((s) => ({ draft: { ...s.draft, gpxFilepath: 'u/track.gpx' } }));
    await renderRouter(routes, { initialUrl: '/plan?back=1' });
    expect((toggle().props as { isOn: boolean }).isOn).toBe(true);

    await fireEvent(toggle(), 'isOnChange', { nativeEvent: { isOn: false } });
    await waitFor(() => expect(shows('Only start, goal and end are saved.')).toBe(true));
    await done();

    await waitFor(() => expect(useTourDraftStore.getState().gpxRemoved).toBe(true));
    expect(useTourDraftStore.getState().track).toBeNull();
    // The points stay where they were.
    expect(useTourDraftStore.getState().draft.endPoint).toEqual({ lng: C[0], lat: C[1] });
  });

  it("should keep the tour's track as it is when Done changes nothing", async () => {
    planned({ start: point(A, 'Valley'), goal: point(B, 'Summit'), end: point(C, 'Village') });
    useTourDraftStore.setState((s) => ({
      track: null,
      gpxRemoved: false,
      draft: { ...s.draft, gpxFilepath: 'u/track.gpx' },
    }));
    await renderRouter(routes, { initialUrl: '/plan?back=1' });

    await done();

    await waitFor(() => expect(screen).toHavePathname('/tour/edit'));
    expect(useTourDraftStore.getState().track).toBeNull();
    expect(useTourDraftStore.getState().gpxRemoved).toBe(false);
  });

  it('should start off for an edited tour without a track, and add none', async () => {
    planned({ start: point(A, 'Valley'), goal: point(B, 'Summit'), end: point(C, 'Village') });
    useTourDraftStore.setState({ track: null });
    await renderRouter(routes, { initialUrl: '/plan?back=1' });

    expect((toggle().props as { isOn: boolean }).isOn).toBe(false);
    await done();

    await waitFor(() => expect(useTourDraftStore.getState().route?.track).toBeNull());
    expect(useTourDraftStore.getState().track).toBeNull();
  });
});

describe('plan sheet: kept across a restart (#40)', () => {
  async function done() {
    let node: Node | null =
      screen.container.queryAll((n) => (n.props as { label?: string }).label === 'Done')[0] ?? null;
    while (node && !(node.props as { onButtonPress?: unknown }).onButtonPress) node = node.parent;
    await fireEvent(node!, 'buttonPress');
  }

  it('should keep its points as they change, and leave nothing behind once done', async () => {
    planned({ start: point(A, 'Valley'), goal: point(B, 'Summit'), end: point(C, 'Village') });
    // Nothing changed in the form: the step's points alone are worth keeping.
    useTourDraftStore.setState({ dirty: false });
    await renderRouter(routes, { initialUrl: '/plan?back=1' });
    await waitFor(() => expect(shown().points).toHaveLength(3));
    // Opened, nothing changed yet: nothing a restart would lose.
    expect(useTourDraftStore.getState().stepWork).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Reverse direction' }));

    await waitFor(() =>
      expect(useTourDraftStore.getState().stepWork).toMatchObject({
        at: 'plan',
        back: true,
        // The point the next tap sets comes back too.
        active: 'goal',
        plan: { points: { start: { name: 'Village' }, end: { name: 'Valley' } } },
      }),
    );
    storeOpenDrafts();
    expect(JSON.parse(draftStorage.read('kept-draft')!)).toMatchObject({
      kind: 'tour',
      value: { stepWork: { at: 'plan' } },
    });
    await done();
    await waitFor(() => expect(screen).toHavePathname('/tour/edit'));
    expect(useTourDraftStore.getState().stepWork).toBeNull();
  });

  it('should go on with the points a restart interrupted, and take them on Done unchanged', async () => {
    // The tour as saved runs A → C; the step was turned around when the app closed.
    planned({ start: point(A, 'Valley'), goal: point(B, 'Summit'), end: point(C, 'Village') });
    useTourDraftStore.setState({
      stepWork: {
        at: 'plan',
        back: true,
        following: true,
        plan: {
          points: {
            start: point(C, 'Village'),
            goal: point(B, 'Summit'),
            end: { ...point(A, 'Valley'), loading: true },
          },
          track: { points: [C, B, A], legs: [], goal: 1 },
        },
      },
    });
    await renderRouter(routes, { initialUrl: '/plan?back=1' });

    await waitFor(() =>
      expect(shown().points).toEqual([
        { at: C, kind: 'start' },
        { at: B, kind: 'goal' },
        { at: A, kind: 'end' },
      ]),
    );
    // A name still being looked up when the app closed doesn't stay loading.
    expect(shows('Valley')).toBe(true);
    await done();

    await waitFor(() =>
      expect(useTourDraftStore.getState().route?.points.start?.location).toEqual({
        lng: C[0],
        lat: C[1],
      }),
    );
  });
});

describe('plan sheet: the card', () => {
  const MUERREN: LocationResult = {
    name: 'Mürren',
    lng: 7.892,
    lat: 46.559,
    origin: 'gazetteer',
    zoom: 14,
  } as LocationResult;

  it('should make the end the point the next map tap sets', async () => {
    planned({ start: point(A, 'Valley'), goal: point(B, 'Summit'), end: null });
    await renderRouter(routes, { initialUrl: '/plan?back=1' });

    await fireEvent.press(screen.getByRole('button', { name: 'End: Optional' }));
    await act(() => useMapStore.getState().tapHandler!(C));

    await waitFor(() => expect(shown().points?.at(-1)).toEqual({ at: C, kind: 'end' }));
  });

  it('should give the results its room, then set the point and fly the map to the place', async () => {
    mockResults.current = [MUERREN];
    planned({ start: null, goal: null, end: null });
    await renderRouter(routes, { initialUrl: '/plan?back=1' });
    // The map under the sheet takes each camera request at once: kept as they come.
    const flights: unknown[] = [];
    const stop = useMapStore.subscribe((s) => s.camera && flights.push(s.camera));
    // The results take the card's place: the keyboard leaves no room for both.
    expect(screen.queryByRole('button', { name: 'Start: Optional' })).toBeNull();

    await fireEvent(row('Mürren')!, 'buttonPress');

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^Start: (Mürren|Loading)/ })).toBeTruthy(),
    );
    // Centred at the place's own zoom, and held there while the route's line forms.
    expect(flights).toEqual([{ kind: 'fly', center: [7.892, 46.559], zoom: 14 }]);
    expect(useMapStore.getState().cameraHeld).toBe(true);
    stop();
  });
});

describe('plan sheet: how planning works', () => {
  const INTRO = 'How to plan a tour';
  afterEach(() => jest.restoreAllMocks());

  function newTour() {
    useTourDraftStore.setState({
      mode: 'create',
      draftId: 'draft-new',
      draft: emptyDraft() as never,
      goal: null,
      route: null,
      track: null,
    });
  }

  it('should explain the points and the track by itself on a first new tour, and on request', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await putCached('plan-intro-seen', undefined as never);
    newTour();
    await renderRouter(routes, { initialUrl: '/plan' });

    await waitFor(
      () =>
        expect(alert).toHaveBeenCalledWith(
          INTRO,
          expect.stringMatching(/Only the goal is needed.*bus or train stop/s),
          expect.anything(),
        ),
      { timeout: 2000 },
    );
    expect(await getCached('plan-intro-seen')).toBe(true);

    alert.mockClear();
    await fireEvent(row('How does planning work?')!, 'buttonPress');
    expect(alert).toHaveBeenCalledWith(INTRO, expect.any(String), expect.anything());

    // Also from the card's own row of buttons, in sight at the sheet's smallest height.
    alert.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: 'How does planning work?' }));
    expect(alert).toHaveBeenCalledWith(INTRO, expect.any(String), expect.anything());
  }, 15000);

  it('should not open by itself once seen on this device', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await putCached('plan-intro-seen', true);
    newTour();
    await renderRouter(routes, { initialUrl: '/plan' });
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(alert).not.toHaveBeenCalledWith(INTRO, expect.anything(), expect.anything());
  }, 15000);

  it('should not open by itself when a route is edited', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await putCached('plan-intro-seen', undefined as never);
    planned({ start: null, goal: point(B, 'Summit'), end: null });
    await renderRouter(routes, { initialUrl: '/plan?back=1' });
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(alert).not.toHaveBeenCalledWith(INTRO, expect.anything(), expect.anything());
  }, 15000);
});
