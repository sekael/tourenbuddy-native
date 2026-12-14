import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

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

type PanelProps = Partial<Parameters<typeof TrackDrawPanel>[0]>;

function panel(props: PanelProps = {}) {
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
      canDelete={props.canDelete ?? false}
      picked={props.picked ?? null}
      closed={false}
      following={props.following ?? true}
      onFollowChange={props.onFollowChange ?? jest.fn()}
      onToggleOverlay={props.onToggleOverlay ?? jest.fn()}
      onUndo={jest.fn()}
      onRedo={jest.fn()}
      onDelete={props.onDelete ?? jest.fn()}
      onClear={props.onClear ?? jest.fn()}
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

describe('track draw panel (web): overlays', () => {
  it('should offer the slope classes beside, not among, what the line follows', () => {
    const onToggleOverlay = jest.fn();
    panel({ onToggleOverlay });

    const follows = screen.getByRole('group', { name: 'The line follows' });
    const slope = screen.getByRole('button', { name: 'Slope classes' });
    expect(follows.contains(slope)).toBe(false);
    expect(
      within(follows)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Hiking trails', 'Ski routes']);
    fireEvent.click(slope);
    expect(onToggleOverlay).toHaveBeenCalledWith('slope');
  });
});

describe('track draw panel (web): the options iOS and Android have', () => {
  it('should delete only a selected point, from the bin beside undo and redo', () => {
    const onDelete = jest.fn();
    panel({ onDelete });
    const bin = screen.getByRole('button', { name: 'Delete point' }) as HTMLButtonElement;
    expect(bin.disabled).toBe(true);
  });

  it('should say what a selected point does next, and delete it', () => {
    const onDelete = jest.fn();
    panel({ onDelete, canDelete: true, picked: 'point' });

    expect(screen.getByRole('status').textContent).toBe(
      'Drag the selected point, or tap the map where it should go. The bin removes the selected point.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete point' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('should clear the drawing', () => {
    const onClear = jest.fn();
    panel({ onClear });

    fireEvent.click(screen.getByRole('button', { name: 'Clear the drawing' }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('should switch following off, and say the line goes straight', () => {
    const onFollowChange = jest.fn();
    panel({ onFollowChange, following: false });

    expect(screen.getByRole('status').textContent).toBe('Straight lines between the points');
    fireEvent.click(screen.getByRole('switch', { name: 'Follow the trails' }));
    expect(onFollowChange).toHaveBeenCalledWith(true);
  });
});

describe('useTrackDrawing (web): delete, clear and straight lines', () => {
  const D: LngLat = [7.83, 46.49];
  const drawing = (seed: DrawnTrack = traverse) =>
    renderHook(() =>
      useTrackDrawing({
        seed,
        network: () => null,
        skiTemplate: async () => null,
        straight: () => true,
      }),
    ).result;
  const settled = async (result: ReturnType<typeof drawing>) =>
    waitFor(() => expect(result.current.busy).toBe(false));

  it('should take out a point between, its neighbours joined, and undo it', async () => {
    const line: DrawnTrack = {
      points: [A, B, C, D],
      legs: [
        [A, B],
        [B, C],
        [C, D],
      ],
    };
    const result = drawing(line);

    act(() => result.current.remove(1));
    await settled(result);
    expect(result.current.track).toEqual({
      points: [A, C, D],
      legs: [
        [A, C],
        [C, D],
      ],
    });

    act(() => result.current.undo());
    expect(result.current.track).toEqual(line);
  });

  it('should keep a route’s goal and shift it past a point taken out before it', async () => {
    const result = drawing();

    act(() => result.current.remove(1));
    await settled(result);
    expect(result.current.track).toEqual(traverse);

    act(() => result.current.remove(0));
    await settled(result);
    expect(result.current.track).toEqual({ points: [B, C], legs: [[B, C]], goal: 0 });
  });

  it('should clear every point in one step undo takes back', () => {
    const result = drawing();

    act(() => result.current.clear());
    expect(result.current.track.points).toEqual([]);

    act(() => result.current.undo());
    expect(result.current.track).toEqual(traverse);
  });

  it('should draw a new leg straight to the tap while following is off', async () => {
    const result = drawing();

    act(() => result.current.add(D, 30));
    await settled(result);
    expect(result.current.track.points.at(-1)).toEqual(D);
    expect(result.current.track.legs.at(-1)).toEqual([C, D]);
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
