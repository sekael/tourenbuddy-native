import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';

import type { DrawnTrack } from '@/features/map/domain/drawn-track';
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

  it('should not offer it when the way down is flown: the line would take off at its landing', async () => {
    editing(['hiking', 'paragliding']);
    await renderRouter(routes, { initialUrl: '/draw' });
    await waitFor(() => expect(handles()).toHaveLength(3));

    expect(row('Reverse direction')).toBeNull();
    // The way there can still be shaped: the sheet is open, its other rows show.
    expect(row('Clear the drawing')).not.toBeNull();
  });
});
