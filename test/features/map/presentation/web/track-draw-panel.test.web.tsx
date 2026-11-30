import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';

import '@/core/i18n';
import type { DrawnTrack } from '@/features/map/domain/drawn-track';
import type { LngLat } from '@/features/map/domain/entities/trail';
import { TrackDrawPanel } from '@/features/map/presentation/web/track-draw-panel.web';
import { useTrackDrawing } from '@/features/map/presentation/web/use-track-drawing.web';

// maplibre-gl ships an ES module alone, which Jest can't load; the drawing never touches the map.
jest.mock('maplibre-gl', () => ({}), { virtual: true });
// The terrain profile is a network call: none here, the numbers stay unknown.
jest.mock('@/features/tours/data/services/swisstopo-profile-service', () => ({
  getTrackProfile: jest.fn().mockResolvedValue(null),
}));
jest.mock('@/core/web/use-element-size.web', () => ({ useElementSize: () => ({ width: 320 }) }));

const A: LngLat = [7.8, 46.5];
const B: LngLat = [7.81, 46.51];
const C: LngLat = [7.82, 46.5];

/** Valley A up to the summit B, down to C. */
const traverse: DrawnTrack = {
  points: [A, B, C],
  legs: [
    [A, B],
    [B, C],
  ],
  goal: 1,
};

function panel(props: { busy?: boolean; onReverse?: () => void } = {}) {
  render(
    <TrackDrawPanel
      overlays={[]}
      network={null}
      byActivity={false}
      issue={null as never}
      points={3}
      metrics={{ distance: 3000, ascent: null, descent: null }}
      minutes={null}
      profile={null}
      profileBands={[]}
      busy={props.busy ?? false}
      canUndo={false}
      canRedo={false}
      closed={false}
      onToggleOverlay={jest.fn()}
      onUndo={jest.fn()}
      onRedo={jest.fn()}
      onReturnToStart={jest.fn()}
      onReverse={props.onReverse}
      onCancel={jest.fn()}
      onDone={jest.fn()}
    />,
  );
  return screen.queryByRole('button', { name: 'Reverse direction' }) as HTMLButtonElement | null;
}

describe('track draw panel (web): reverse direction', () => {
  it('should reverse the line from its own button beside "To start"', () => {
    const onReverse = jest.fn();
    fireEvent.click(panel({ onReverse })!);

    expect(onReverse).toHaveBeenCalledTimes(1);
    // "To start" keeps its name beside it, also when its words are hidden on a narrow phone.
    expect(screen.getByRole('button', { name: 'To start' })).toBeTruthy();
  });

  it('should be disabled while a leg is still being routed', () => {
    expect(panel({ busy: true, onReverse: jest.fn() })!.disabled).toBe(true);
  });

  it('should be absent when the way down is flown', () => {
    expect(panel()).toBeNull();
  });
});

describe('useTrackDrawing (web): reverse direction', () => {
  const drawing = () =>
    renderHook(() =>
      useTrackDrawing({ seed: traverse, network: () => null, skiTemplate: async () => null }),
    ).result;

  it('should swap start and end in one step that undo takes back and redo repeats', () => {
    const result = drawing();
    const back = {
      points: [C, B, A],
      legs: [
        [C, B],
        [B, A],
      ],
      goal: 1,
    };

    act(() => result.current.reverse());
    expect(result.current.track).toEqual(back);

    act(() => result.current.undo());
    expect(result.current.track).toEqual(traverse);

    act(() => result.current.redo());
    expect(result.current.track).toEqual(back);
  });

  it('should ignore a reversal pressed while a tap still waits for its leg', async () => {
    const result = drawing();
    const D: LngLat = [7.83, 46.49];

    act(() => {
      result.current.add(D, 30);
      result.current.reverse();
    });

    await waitFor(() => expect(result.current.busy).toBe(false));
    // The tap went on from the end as drawn; the reversal never ran.
    expect(result.current.track.points).toEqual([A, B, C, D]);
  });
});
