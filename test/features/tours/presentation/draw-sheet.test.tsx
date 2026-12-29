import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';

import type { LocationResult } from '@/features/map/data/services/swisstopo-search-service';
import type { DrawnTrack } from '@/features/map/domain/drawn-track';
import { gpxCache } from '@/features/tours/data/services/gpx-cache';
import { getTrackProfile } from '@/features/tours/data/services/swisstopo-profile-service';
import type { LngLat } from '@/features/map/domain/entities/trail';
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

const A: LngLat = [7.8, 46.5];
const B: LngLat = [7.81, 46.51];
const C: LngLat = [7.82, 46.5];

/** Valley A up to the summit B, down to C: a traverse, its goal in the middle. */
const traverse: DrawnTrack = {
  points: [A, B, C],
  legs: [
    [A, B],
    [B, C],
  ],
  goal: 1,
};

function editing(tourTypes: string[]) {
  useTourDraftStore.setState({
    draft: { ...emptyDraft(), tourTypes } as never,
    goal: { lng: B[0], lat: B[1] },
    track: { text: '', label: '', line: [A, B, C], drawing: traverse },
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

/** Every text the sheet shows, the SwiftUI rows' titles and subtitles too. */
const texts = () => [
  ...screen.container
    .queryAll((n) => typeof (n.props as { text?: unknown }).text === 'string')
    .map((n) => asRead((n.props as { text: string }).text)),
  // The card's numbers are the app's own text.
  ...screen.queryAllByText(/./).map((n) => [n.props.children].flat().join('')),
];

/** The line's handles as the map shows them: where each point is and what it is. */
const handles = () =>
  useMapStore.getState().editHandles?.points.map(({ at, kind }) => ({ at, kind }));

beforeEach(() => {
  signIn();
  mockResults.current = [];
});

describe('draw sheet: reverse direction', () => {
  it('should run the line the other way in one step, start and end swapped, and undo it', async () => {
    editing(['hiking']);
    await renderRouter(routes, { initialUrl: '/draw' });
    await waitFor(() => expect(handles()).toHaveLength(3));

    // Beside undo, redo and delete in the sheet's header.
    await fireEvent.press(screen.getByRole('button', { name: 'Reverse direction' }));

    await waitFor(() =>
      expect(handles()).toEqual([
        { at: C, kind: 'start' },
        { at: B, kind: 'goal' },
        { at: A, kind: 'end' },
      ]),
    );

    // Undo: the drawing's own history takes the reversal back.
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));

    await waitFor(() =>
      expect(handles()).toEqual([
        { at: A, kind: 'start' },
        { at: B, kind: 'goal' },
        { at: C, kind: 'end' },
      ]),
    );
  });

  it('should show it disabled before there is a leg to run the other way', async () => {
    useTourDraftStore.setState({
      draft: { ...emptyDraft(), tourTypes: ['hiking'] } as never,
      goal: null,
      track: null,
    });
    await renderRouter(routes, { initialUrl: '/draw' });

    expect(screen.getByRole('button', { name: 'Reverse direction' })).toBeDisabled();
  });

  it('should not offer it when the way down is flown: the line would take off at its landing', async () => {
    editing(['hiking', 'paragliding']);
    await renderRouter(routes, { initialUrl: '/draw' });
    await waitFor(() => expect(handles()).toHaveLength(3));

    expect(screen.queryByRole('button', { name: 'Reverse direction' })).toBeNull();
    // The way there can still be shaped: the sheet is open, undo and the rows show.
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
    expect(row('Clear the drawing')).not.toBeNull();
  });
});

describe('draw sheet: a saved track', () => {
  const PATH = 'user/tour.gpx';
  const line = (points: LngLat[]): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: points.map(([lng, lat]) => [lng, lat, 1500]) },
      },
    ],
  });

  it('should open with the saved line, not a straight line between the stops', async () => {
    // The form loaded it before it opened the map; no track waits in the form.
    gpxCache.set(PATH, line([A, B, C]));
    useTourDraftStore.setState({
      tourId: 'tour-1',
      draft: { ...emptyDraft(), tourTypes: ['hiking'], gpxFilepath: PATH } as never,
      goal: { lng: B[0], lat: B[1] },
      track: null,
      gpxRemoved: false,
    });
    await renderRouter(routes, { initialUrl: '/draw' });

    await waitFor(() =>
      expect(handles()).toEqual([
        { at: A, kind: 'start' },
        { at: B, kind: 'goal' },
        { at: C, kind: 'end' },
      ]),
    );
  });

  it('should start from the stops once the saved track was removed in the form', async () => {
    gpxCache.set(PATH, line([A, B, C]));
    useTourDraftStore.setState({
      tourId: 'tour-1',
      draft: { ...emptyDraft(), tourTypes: ['hiking'], gpxFilepath: PATH } as never,
      goal: { lng: B[0], lat: B[1] },
      track: null,
      gpxRemoved: true,
    });
    await renderRouter(routes, { initialUrl: '/draw' });

    await waitFor(() => expect(handles()).toEqual([{ at: B, kind: 'goal' }]));
  });

  it("should show the saved track's own climb at once, not wait for the terrain's", async () => {
    gpxCache.set(PATH, {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [
              [...A, 1500],
              [...B, 2000],
              [...C, 1700],
            ],
          },
        },
      ],
    });
    useTourDraftStore.setState({
      tourId: 'tour-1',
      draft: { ...emptyDraft(), tourTypes: ['hiking'], gpxFilepath: PATH } as never,
      goal: { lng: B[0], lat: B[1] },
      track: null,
      gpxRemoved: false,
    });
    jest.mocked(getTrackProfile).mockClear();
    await renderRouter(routes, { initialUrl: '/draw' });

    expect(texts().some((t) => /↑\s500\sm/.test(t))).toBe(true);
    expect(texts()).not.toContain('Loading the elevation profile…');
    await act(() => jest.advanceTimersByTimeAsync(400));
    expect(getTrackProfile).not.toHaveBeenCalled();
  });
});

describe('draw sheet: the numbers', () => {
  it('should show a line that only goes down as known, not as heights still loading', async () => {
    jest.mocked(getTrackProfile).mockResolvedValue({ line: [B, C], heights: [2000, 1500] });
    useTourDraftStore.setState({
      draft: { ...emptyDraft(), tourTypes: ['hiking'] } as never,
      goal: { lng: B[0], lat: B[1] },
      track: {
        text: '',
        label: '',
        line: [B, C],
        drawing: { points: [B, C], legs: [[B, C]], goal: 0 },
      },
    });
    await renderRouter(routes, { initialUrl: '/draw' });

    // The profile is asked for 300 ms after the line last changed.
    await act(() => jest.advanceTimersByTimeAsync(400));

    await waitFor(() => expect(texts().some((t) => /↓\s500\sm/.test(t))).toBe(true));
    expect(texts()).not.toContain('Loading the elevation profile…');
    jest.mocked(getTrackProfile).mockResolvedValue(null);
  });
});

describe('draw sheet: start and end follow the line', () => {
  it('should move the end to a point drawn past it at once, and keep it there on Done', async () => {
    editing(['hiking']);
    // Done opens the form, which keys its state by the draft (no UUIDs under Jest).
    useTourDraftStore.setState({ draftId: 'draft-1' });
    await renderRouter(routes, { initialUrl: '/draw' });
    await waitFor(() => expect(handles()).toHaveLength(3));
    const D: LngLat = [7.83, 46.49];

    await act(async () => useMapStore.getState().tapHandler!(D));

    // Live: the end is the new last point, the old end one on the way.
    await waitFor(() =>
      expect(handles()).toEqual([
        { at: A, kind: 'start' },
        { at: B, kind: 'goal' },
        { at: C, kind: 'via' },
        { at: D, kind: 'end' },
      ]),
    );

    // The toolbar's SwiftUI Done.
    let done: Node | null =
      screen.container.queryAll((n) => (n.props as { label?: string }).label === 'Done')[0] ?? null;
    while (done && !(done.props as { onButtonPress?: unknown }).onButtonPress) done = done.parent;
    await fireEvent(done!, 'buttonPress');

    await waitFor(() =>
      expect(useTourDraftStore.getState().draft).toMatchObject({
        startPoint: { lng: A[0], lat: A[1] },
        endPoint: { lng: D[0], lat: D[1] },
      }),
    );
  });
});

describe('draw sheet: kept across a restart (#40)', () => {
  async function done() {
    let node: Node | null =
      screen.container.queryAll((n) => (n.props as { label?: string }).label === 'Done')[0] ?? null;
    while (node && !(node.props as { onButtonPress?: unknown }).onButtonPress) node = node.parent;
    await fireEvent(node!, 'buttonPress');
  }

  it('should keep the drawing as it changes, and leave nothing behind once done', async () => {
    editing(['hiking']);
    useTourDraftStore.setState({ draftId: 'draft-1', stepWork: null });
    await renderRouter(routes, { initialUrl: '/draw' });
    await waitFor(() => expect(handles()).toHaveLength(3));
    expect(useTourDraftStore.getState().stepWork).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Reverse direction' }));

    await waitFor(() =>
      expect(useTourDraftStore.getState().stepWork).toMatchObject({
        at: 'draw',
        drawing: { points: [C, B, A] },
      }),
    );
    await done();
    await waitFor(() => expect(screen).toHavePathname('/tour/edit'));
    expect(useTourDraftStore.getState().stepWork).toBeNull();
  });

  it('should go on with a drawing a restart interrupted, framed, and take it on Done unchanged', async () => {
    editing(['hiking']);
    const turned: DrawnTrack = {
      points: [C, B, A],
      legs: [
        [C, B],
        [B, A],
      ],
      goal: 1,
    };
    useTourDraftStore.setState({
      draftId: 'draft-1',
      stepWork: { at: 'draw', drawing: turned, following: true },
    });
    const requestCamera = jest.spyOn(useMapStore.getState(), 'requestCamera');
    await renderRouter(routes, { initialUrl: '/draw' });

    await waitFor(() =>
      expect(handles()).toEqual([
        { at: C, kind: 'start' },
        { at: B, kind: 'goal' },
        { at: A, kind: 'end' },
      ]),
    );
    // The map starts wide after a restart: it shows the drawing.
    expect(requestCamera).toHaveBeenCalledWith({ kind: 'fit', bounds: [A, [C[0], B[1]]] });
    await done();

    await waitFor(() =>
      expect(useTourDraftStore.getState().track?.drawing?.points).toEqual([C, B, A]),
    );
  });
});

describe('draw sheet: pulling a leg', () => {
  it('should keep the handles the drag started from until the leg has gone through', async () => {
    editing(['hiking']);
    await renderRouter(routes, { initialUrl: '/draw' });
    await waitFor(() => expect(handles()).toHaveLength(3));
    await act(async () => useMapStore.getState().editHandles!.pick({ leg: 0 }));
    await waitFor(() => expect(useMapStore.getState().editHandles?.picked).toEqual({ leg: 0 }));
    // The map runs the dragged line through the finger while these are the handles it started
    // from: any other published before the leg goes through shows the old line for a moment.
    const published: { points: unknown[] }[] = [];
    const stop = useMapStore.subscribe(
      (s, prev) => s.editHandles !== prev.editHandles && published.push(s.editHandles!),
    );
    const P: LngLat = [7.79, 46.51];

    await act(async () => useMapStore.getState().editHandles!.pull(0, P));

    await waitFor(() => expect(handles()).toHaveLength(4));
    expect(published.every((h) => h.points.length === 4)).toBe(true);
    expect(useMapStore.getState().editHandles?.picked).toEqual({ point: 1 });
    stop();
  });
});

describe('draw sheet: search', () => {
  it('should fly the map to a chosen place and leave the line as it is', async () => {
    mockResults.current = [
      { name: 'Kleine Scheidegg', lng: 7.96, lat: 46.585, origin: 'gazetteer', zoom: 14 },
    ] as LocationResult[];
    editing(['hiking']);
    await renderRouter(routes, { initialUrl: '/draw' });
    await waitFor(() => expect(handles()).toHaveLength(3));
    // The map under the sheet takes each camera request at once: kept as they come.
    const flights: unknown[] = [];
    const stop = useMapStore.subscribe((s) => s.camera && flights.push(s.camera));

    await fireEvent(row('Kleine Scheidegg')!, 'buttonPress');

    expect(flights).toEqual([{ kind: 'fly', center: [7.96, 46.585], zoom: 14 }]);
    expect(useMapStore.getState().cameraHeld).toBe(true);
    // No point there: the next tap draws.
    expect(handles()).toEqual([
      { at: A, kind: 'start' },
      { at: B, kind: 'goal' },
      { at: C, kind: 'end' },
    ]);
    // The card is back, with the edit buttons.
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
    stop();
  });
});
