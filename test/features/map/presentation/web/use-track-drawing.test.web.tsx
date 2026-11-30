import { act, renderHook, waitFor } from '@testing-library/react';

import type { DrawnTrack } from '@/features/map/domain/drawn-track';
import type { LngLat } from '@/features/map/domain/entities/trail';
import { useTrackDrawing } from '@/features/map/presentation/web/use-track-drawing.web';

jest.mock('@/features/tours/data/services/swisstopo-profile-service', () => ({
  getTrackProfile: jest.fn().mockResolvedValue(null),
}));

/** Where a leg along the trails bends: it shows which legs were routed. */
const mockBend: LngLat = [0, 0];
// Along the ways a leg bends over `mockBend`; straight it is its two ends.
jest.mock('@/features/map/presentation/web/use-leg-router.web', () => ({
  // The web router's twin, without its map layers (maplibre-gl, which Jest can't load).
  legEnd: jest.requireActual('@/features/map/presentation/leg-router').legEnd,
  useLegRouter: () => ({
    issue: () => null,
    resolve: async (from: LngLat | null, to: LngLat) => ({
      to,
      line: from && [from, mockBend, to],
      off: 0,
    }),
    between: async (from: LngLat, to: LngLat) => [from, mockBend, to],
  }),
}));

const A: LngLat = [7.8, 46.5];
const B: LngLat = [7.81, 46.5];
const C: LngLat = [7.82, 46.5];

const drawing = (seed: DrawnTrack, flownDown: boolean) =>
  renderHook(() =>
    useTrackDrawing({
      seed,
      network: () => 'hiking',
      skiTemplate: async () => null,
      flownDown: () => flownDown,
    }),
  );

describe('useTrackDrawing (web): a flight down goes straight', () => {
  it('should route the way up along the trails and fly the way down straight', async () => {
    const hook = drawing({ points: [A, B, C], legs: [], goal: 1 }, true);

    act(() => hook.result.current.start());

    await waitFor(() =>
      expect(hook.result.current.track.legs).toEqual([
        [A, mockBend, B],
        [B, C],
      ]),
    );
  });

  it('should follow the ways down when another activity goes down too', async () => {
    const hook = drawing({ points: [A, B, C], legs: [], goal: 1 }, false);

    act(() => hook.result.current.start());

    await waitFor(() => expect(hook.result.current.track.legs[1]).toEqual([B, mockBend, C]));
  });

  it('should draw on from the goal straight, to the landing tapped', async () => {
    const hook = drawing({ points: [A, B], legs: [[A, mockBend, B]], goal: 1 }, true);

    act(() => hook.result.current.add(C, 30));

    await waitFor(() => expect(hook.result.current.track.points).toEqual([A, B, C]));
    expect(hook.result.current.track.legs[1]).toEqual([B, C]);
  });

  it('should follow the ways for a line that names no goal: where the flight starts is unknown', async () => {
    const hook = drawing({ points: [A, B], legs: [[A, mockBend, B]] }, true);

    act(() => hook.result.current.add(C, 30));

    await waitFor(() => expect(hook.result.current.track.legs[1]).toEqual([B, mockBend, C]));
  });
});
