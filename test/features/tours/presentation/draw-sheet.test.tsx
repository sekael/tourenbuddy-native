import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';

import type { DrawnTrack } from '@/features/map/domain/drawn-track';
import { gpxCache } from '@/features/tours/data/services/gpx-cache';
import { getTrackProfile } from '@/features/tours/data/services/swisstopo-profile-service';
import type { LngLat } from '@/features/map/domain/entities/trail';
import { useMapStore } from '@/features/map/presentation/stores/map-store';
import {
  emptyDraft,
  useTourDraftStore,
} from '@/features/tours/presentation/stores/tour-draft-store';

import { signIn } from '../../../support/auth';
import { routes as appRoutes } from '../../../app/routes';

// The terrain profile is a network call: none here, the numbers stay unknown.
jest.mock('@/features/tours/data/services/swisstopo-profile-service', () => ({
  getTrackProfile: jest.fn().mockResolvedValue(null),
}));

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
    screen.container.queryAll((n) => (n.props as { text?: string }).text === title)[0] ?? null;
  while (node && !(node.props as { onButtonPress?: unknown }).onButtonPress) node = node.parent;
  return node;
}

/** Every text the sheet shows, the SwiftUI rows' titles and subtitles too. */
const texts = () =>
  screen.container
    .queryAll((n) => typeof (n.props as { text?: unknown }).text === 'string')
    .map((n) => (n.props as { text: string }).text);

/** The line's handles as the map shows them: where each point is and what it is. */
const handles = () =>
  useMapStore.getState().editHandles?.points.map(({ at, kind }) => ({ at, kind }));

beforeEach(() => signIn());

describe('draw sheet: reverse direction', () => {
  it('should run the line the other way in one step, start and end swapped, and undo it', async () => {
    editing(['hiking']);
    await renderRouter(routes, { initialUrl: '/draw' });
    await waitFor(() => expect(handles()).toHaveLength(3));

    await act(() => fireEvent(row('Reverse direction')!, 'buttonPress'));

    await waitFor(() =>
      expect(handles()).toEqual([
        { at: C, kind: 'start' },
        { at: B, kind: 'goal' },
        { at: A, kind: 'end' },
      ]),
    );

    // Undo, in the sheet's header: the drawing's own history takes the reversal back.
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

    const reverse = row('Reverse direction')!;
    const modifiers = (reverse.props as { modifiers: { $type: string; disabled?: boolean }[] })
      .modifiers;
    expect(modifiers.find((m) => m.$type === 'disabled')).toMatchObject({ disabled: true });
  });

  it('should not offer it when the way down is flown: the line would take off at its landing', async () => {
    editing(['hiking', 'paragliding']);
    await renderRouter(routes, { initialUrl: '/draw' });
    await waitFor(() => expect(handles()).toHaveLength(3));

    expect(row('Reverse direction')).toBeNull();
    // The way there can still be shaped: the sheet is open, its other rows show.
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
