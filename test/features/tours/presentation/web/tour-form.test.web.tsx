import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';

import '@/core/i18n';
import type { LngLat } from '@/features/map/domain/entities/trail';
import { useTourAttachmentsStore } from '@/features/tours/presentation/stores/tour-attachments-store';
import { TourForm, type TourFormHandle } from '@/features/tours/presentation/web/tour-form.web';

import { signIn } from '../../../../support/auth';

// Valley A up to the summit B, down to C: the saved track's line.
const A: LngLat = [7.8, 46.5];
const B: LngLat = [7.81, 46.52];
const C: LngLat = [7.82, 46.5];

jest.mock('@/features/tours/data/services/gpx-track-service', () => ({
  loadGpxTrack: jest.fn(async () => ({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: [
            [7.8, 46.5],
            [7.81, 46.52],
            [7.82, 46.5],
          ],
        },
      },
    ],
  })),
}));
// No lookups: the points keep the names they have.
jest.mock('@/features/tours/data/services/swisstopo-name-service', () => ({
  suggestTourName: jest.fn().mockResolvedValue(null),
}));
jest.mock('@/features/tours/data/services/swisstopo-elevation-service', () => ({
  getElevation: jest.fn().mockResolvedValue(null),
}));

const saved = {
  name: 'Summit',
  tourTypes: ['hiking'],
  startPoint: { lng: A[0], lat: A[1] },
  startPointName: 'Valley',
  endPoint: { lng: C[0], lat: C[1] },
  endPointName: 'Village',
  gpxFilepath: 'u/track.gpx',
} as never;

function form(props: Partial<Parameters<typeof TourForm>[0]> = {}) {
  const ref = createRef<TourFormHandle>();
  const onEditRoute = jest.fn();
  const view = render(
    <TourForm
      ref={ref}
      submitLabel="Save"
      tourId="tour-1"
      mode="edit"
      currentGoal={{ lng: B[0], lat: B[1] }}
      initialDraft={saved}
      onEditRoute={onEditRoute}
      {...props}
    />,
  );
  return { ref, onEditRoute, rerender: view.rerender };
}

beforeEach(() => {
  signIn();
  // Attachments load from the backend: not part of the route.
  useTourAttachmentsStore.setState({ load: jest.fn(async () => {}) } as never);
});

describe('tour form (web): start, goal and end move in the route step only', () => {
  it('should offer no pick, remove, suggestion or round trip of its own', () => {
    form();

    expect(screen.queryByRole('button', { name: /^(Pick|Change|Round trip)$/ })).toBeNull();
    expect(screen.queryByTestId('remove-start-btn')).toBeNull();
    expect(screen.queryByTestId('remove-end-btn')).toBeNull();
    expect(screen.getByTestId('change-route-btn')).toBeTruthy();
  });

  it('should offer one way onto the map, the route step: no drawing beside it (O-7)', () => {
    form();

    expect(screen.getAllByRole('button', { name: /on (the )?map/i })).toEqual([
      screen.getByTestId('change-route-btn'),
    ]);
    expect(screen.getByTestId('change-route-btn').textContent).toBe('Edit on the map');
  });

  it('should open the route step with the saved track to edit, its stops on it', async () => {
    const { onEditRoute } = form();

    fireEvent.click(screen.getByTestId('change-route-btn'));

    await waitFor(() => expect(onEditRoute).toHaveBeenCalled());
    const route = onEditRoute.mock.lastCall![0];
    expect(route.drawing.points[0]).toEqual(A);
    expect(route.drawing.points.at(-1)).toEqual(C);
    expect(route.fixedLine).toBeNull();
    expect(route.start).toMatchObject({ location: { lng: A[0], lat: A[1] }, name: 'Valley' });
  });

  it('should take the saved track away when the route step saves none', async () => {
    const { ref, rerender } = form();

    rerender(
      <TourForm
        ref={ref}
        submitLabel="Save"
        tourId="tour-1"
        mode="edit"
        currentGoal={{ lng: B[0], lat: B[1] }}
        initialDraft={saved}
        drawnTrack={{ points: [], legs: [] }}
      />,
    );

    await waitFor(() => expect(ref.current!.collect(false)?.gpxRemoved).toBe(true));
    // The points stay where they were.
    expect(ref.current!.collect(false)?.draft.endPoint).toEqual({ lng: C[0], lat: C[1] });
  });

  it('should move start and end with the route step', async () => {
    const { ref, rerender } = form();

    await act(async () =>
      rerender(
        <TourForm
          ref={ref}
          submitLabel="Save"
          tourId="tour-1"
          mode="edit"
          currentGoal={{ lng: B[0], lat: B[1] }}
          initialDraft={saved}
          pick={[
            { type: 'start', location: { lng: C[0], lat: C[1] }, name: 'Village' },
            { type: 'end', location: null },
          ]}
        />,
      ),
    );

    const draft = ref.current!.collect(false)!.draft;
    expect(draft.startPoint).toEqual({ lng: C[0], lat: C[1] });
    expect(draft.endPoint).toBeNull();
  });
});

describe("tour form (web): the goal's name is apart from the tour's (owner, 2026-12-15)", () => {
  const goalPick = (name: string) => [
    { type: 'goal' as const, location: { lng: B[0], lat: B[1] }, name, elevation: 2319 },
  ];

  it('should keep the goal named when the tour is renamed', () => {
    const { ref } = form({ initialDraft: { ...(saved as object), goalName: 'Silberen' } as never });

    fireEvent.change(screen.getByLabelText(/Tour name/), { target: { value: 'Herbstwanderung' } });

    // The goal's own field still reads the place.
    expect(screen.getByDisplayValue('Silberen').id).toMatch(/-goal-name$/);
    const draft = ref.current!.collect(false)!.draft;
    expect(draft).toMatchObject({ name: 'Herbstwanderung', goalName: 'Silberen' });
    expect(ref.current!.route().goal.name).toBe('Silberen');
  });

  it('should rename the goal, never a named tour, when the goal moves', async () => {
    const { ref, rerender } = form();

    await act(async () =>
      rerender(
        <TourForm
          ref={ref}
          submitLabel="Save"
          tourId="tour-1"
          mode="edit"
          currentGoal={{ lng: B[0], lat: B[1] }}
          initialDraft={saved}
          pick={goalPick('Silberen')}
        />,
      ),
    );

    await waitFor(() => expect(ref.current!.collect(false)!.draft.goalName).toBe('Silberen'));
    expect(ref.current!.collect(false)!.draft.name).toBe('Summit');
  });

  it("should give a tour without a name the goal's", async () => {
    // A new tour: no mode, no saved draft.
    const { ref, rerender } = form({ mode: undefined, tourId: undefined, initialDraft: undefined });

    await act(async () =>
      rerender(
        <TourForm
          ref={ref}
          submitLabel="Save"
          currentGoal={{ lng: B[0], lat: B[1] }}
          pick={goalPick('Silberen')}
        />,
      ),
    );

    await waitFor(() =>
      expect(ref.current!.collect(false)?.draft).toMatchObject({
        name: 'Silberen',
        goalName: 'Silberen',
      }),
    );
  });
});

describe('tour form (web): an elevation the server refuses never leaves the form', () => {
  const hint = 'Enter an elevation from 0 to 5000 m.';

  it.each([
    ['', null],
    ['0', 0],
    ['5000', 5000],
  ])('should save "%s"', (value, saves) => {
    const { ref } = form();
    const input = document.querySelector<HTMLInputElement>('[id$="-elevation"]')!;
    fireEvent.change(input, { target: { value: '7' } });
    fireEvent.change(input, { target: { value } });

    expect(screen.queryByText(hint)).toBeNull();
    expect(ref.current!.collect()?.draft.elevation).toBe(saves);
  });

  it.each([
    ['elevation', '5001'],
    ['elevation', '-5'],
    ['start-elevation', '99999'],
    ['end-elevation', '-1'],
  ])('should hold back %s = %s and say the range at the field', (field, value) => {
    const { ref } = form();
    const input = document.querySelector<HTMLInputElement>(`[id$="-${field}"]`)!;
    fireEvent.change(input, { target: { value } });

    expect(screen.getByRole('alert').textContent).toBe(hint);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    // The dialog's Save collects without the browser's own check of `max`.
    expect(ref.current!.collect()).toBeNull();
    expect(document.activeElement).toBe(input);

    fireEvent.change(input, { target: { value: '1800' } });
    expect(screen.queryByText(hint)).toBeNull();
    expect(ref.current!.collect()).not.toBeNull();
  });
});
