import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import '@/core/i18n';
import type { DrawnTrack } from '@/features/map/domain/drawn-track';
import type { LngLat } from '@/features/map/domain/entities/trail';
import type { PlannedPoint, RoutePlan, RoutePoints } from '@/features/map/domain/route-plan';
import {
  RoutePlanner,
  type RoutePlannerProps,
} from '@/features/map/presentation/web/route-planner.web';
import { createTrackDrawLayer } from '@/features/map/presentation/web/track-draw-layer.web';
import { getTrackProfile } from '@/features/tours/data/services/swisstopo-profile-service';

// maplibre-gl ships an ES module alone, which Jest can't load: the bounds the planner frames with.
jest.mock(
  'maplibre-gl',
  () => ({
    LngLatBounds: class {
      extend() {
        return this;
      }
    },
  }),
  { virtual: true },
);
jest.mock('@/features/map/presentation/web/frame-tour.web', () => ({
  FLIGHT_SPEED: 1,
  TOUR_ZOOM: 13,
  frameBounds: jest.fn(),
  isBoundsVisible: () => true,
}));
// The points between and the handles as the map would draw them: what was drawn last is read back.
jest.mock('@/features/map/presentation/web/track-draw-layer.web', () => {
  const update = jest.fn();
  return {
    TRACK_PEN: '#1F2937',
    createTrackDrawLayer: jest.fn(() => ({ setup: jest.fn(), update, remove: jest.fn() })),
  };
});
// No ways to load: a leg routed anew goes straight.
jest.mock('@/features/map/data/services/trail-network-service', () => ({
  loadNetworkLines: jest.fn().mockRejectedValue(new Error('offline')),
  TooFarError: class extends Error {},
}));
jest.mock('@/features/tours/data/services/swisstopo-profile-service', () => ({
  getTrackProfile: jest.fn().mockResolvedValue(null),
}));
jest.mock('@/core/web/use-element-size.web', () => ({ useElementSize: () => ({ height: 300 }) }));

// jsdom has no layout, so nothing to scroll to.
Element.prototype.scrollIntoView = jest.fn();

// Valley A up past X to the summit B, down past Y to the village C.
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
const route: RoutePoints = {
  start: point(A, 'Valley'),
  goal: point(B, 'Summit'),
  end: point(C, 'Village'),
};
/** The way planned before, through a point pulled out on each side of the summit. */
const drawn: DrawnTrack = {
  points: [A, X, B, Y, C],
  legs: [
    [A, X],
    [X, B],
    [B, Y],
    [Y, C],
  ],
  goal: 2,
};

/** A screen point: 10 000 px per degree, so the points lie 50 px and more apart. */
type Spot = { x: number; y: number; dist: (o: Spot) => number };
const spot = ([lng, lat]: LngLat): Spot => ({
  x: lng * 10_000,
  y: lat * 10_000,
  dist(o) {
    return Math.hypot(this.x - o.x, this.y - o.y);
  },
});

/** The map the planner binds its gestures to: its handlers, to click it as a user would. */
function fakeMap() {
  const handlers = new Map<string, (e: unknown) => void>();
  return {
    map: {
      getZoom: () => 14,
      getCenter: () => ({ lng: B[0], lat: B[1] }),
      project: (p: LngLat) => spot(p),
      on: (event: string, handler: (e: unknown) => void) => handlers.set(event, handler),
      off: jest.fn(),
      getCanvas: () => ({ style: {} }),
      getContainer: () => document.createElement('div'),
      doubleClickZoom: { disable: jest.fn(), enable: jest.fn() },
      flyTo: jest.fn(),
      jumpTo: jest.fn(),
    },
    click: (at: LngLat) =>
      act(() =>
        handlers.get('click')!({
          point: spot(at),
          lngLat: { lng: at[0], lat: at[1] },
          originalEvent: {},
        }),
      ),
  };
}

function planner(props: Partial<RoutePlannerProps> = {}) {
  const map = fakeMap();
  const onLine = jest.fn();
  const onChange = jest.fn();
  render(
    <RoutePlanner
      map={map.map as never}
      initial={route}
      step="goal"
      title="New tour"
      doneLabel="Continue"
      track={drawn}
      onLine={onLine}
      onChange={onChange}
      onDone={jest.fn()}
      onNextDay={jest.fn()}
      onSelectDay={jest.fn()}
      onCancel={jest.fn()}
      {...props}
    />,
  );
  return {
    click: map.click,
    /** The line the map draws now. */
    line: () => onLine.mock.lastCall?.[0] as LngLat[] | null,
    points: () => onChange.mock.lastCall?.[0] as RoutePoints,
    button: (id: string) => screen.queryByTestId(`planner-${id}`) as HTMLButtonElement | null,
  };
}

/** Where the selected point or handle is ringed on the map, as drawn last. */
const ringed = () => {
  const update = jest.mocked(createTrackDrawLayer).mock.results[0]!.value.update as jest.Mock;
  return update.mock.lastCall?.[4] as LngLat | null;
};

beforeEach(() => jest.mocked(createTrackDrawLayer).mockClear());

describe('route planner (web): undo, redo, reverse and delete as on iOS and Android', () => {
  it('should select a point between with a tap, not remove it, and delete it from the bin', async () => {
    const p = planner();
    // The goal is the active point, and the goal stays: nothing to delete yet.
    expect(p.button('delete')!.disabled).toBe(true);

    p.click(X);

    // Selected and ringed; the line still runs through it.
    expect(ringed()).toEqual(X);
    expect(p.line()).toEqual([A, X, B, Y, C]);

    fireEvent.click(p.button('delete')!);
    // The leg runs on without it, straight here: no ways load.
    await waitFor(() => expect(p.line()).toEqual([A, B, Y, C]));

    await waitFor(() => expect(p.button('undo')!.disabled).toBe(false));
    fireEvent.click(p.button('undo')!);
    expect(p.line()).toEqual([A, X, B, Y, C]);
  });

  it('should move a selected point between to the next map tap', async () => {
    const p = planner();
    const Z: LngLat = [7.803, 46.515];

    p.click(X);
    p.click(Z);

    await waitFor(() => expect(p.line()).toEqual([A, Z, B, Y, C]));
    expect(ringed()).toBeNull();
  });

  it('should run the route the other way along the same path, and undo it', () => {
    const p = planner();

    fireEvent.click(p.button('reverse')!);

    expect(p.points().start?.name).toBe('Village');
    expect(p.points().end?.name).toBe('Valley');
    expect(p.line()).toEqual([C, Y, B, X, A]);

    fireEvent.click(p.button('undo')!);
    expect(p.points().start?.name).toBe('Valley');
    expect(p.line()).toEqual([A, X, B, Y, C]);

    fireEvent.click(p.button('redo')!);
    expect(p.line()).toEqual([C, Y, B, X, A]);
  });

  it('should undo a start removed from its row, with the point between that led from it', () => {
    const p = planner();

    // Its remove button shows beside the next step while the start is the point at hand.
    fireEvent.click(screen.getByTestId('planner-step-start'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Start' }));
    expect(p.points().start).toBeNull();
    expect(p.line()).toEqual([B, Y, C]);

    fireEvent.click(p.button('undo')!);
    expect(p.points().start?.name).toBe('Valley');
    expect(p.line()).toEqual([A, X, B, Y, C]);
  });

  it('should fly the way down straight, a saved descent along the trails too, and keep the way up', () => {
    const saved: DrawnTrack = {
      points: [A, X, B, C],
      legs: [
        [A, X],
        [X, B],
        [B, Y, C],
      ],
      goal: 2,
    };
    const p = planner({
      track: saved,
      tourTypes: ['hiking', 'paragliding'],
      legs: { ascent: ['hiking'], descent: ['paragliding'] },
    });

    expect(p.line()).toEqual([A, X, B, C]);
  });

  it('should keep the way down on its trail when another activity goes down too', () => {
    const saved: DrawnTrack = {
      points: [A, X, B, C],
      legs: [
        [A, X],
        [X, B],
        [B, Y, C],
      ],
      goal: 2,
    };
    const p = planner({
      track: saved,
      tourTypes: ['hiking', 'paragliding'],
      legs: { ascent: ['hiking'], descent: ['hiking', 'paragliding'] },
    });

    expect(p.line()).toEqual([A, X, B, Y, C]);
  });

  it('should not offer reverse when the way down is flown', () => {
    const p = planner({ tourTypes: ['paragliding'] });

    expect(p.button('reverse')).toBeNull();
    expect(p.button('undo')).not.toBeNull();
  });
});

describe('route planner (web): skip', () => {
  it('should not offer Skip once goal and end are set', () => {
    const p = planner({ initial: { ...route, start: null }, step: 'start', track: null });

    expect(p.button('skip')).toBeNull();
  });

  it('should offer Skip on an empty start with steps to go on to', () => {
    const p = planner({
      initial: { start: null, goal: null, end: null },
      step: 'start',
      track: null,
    });

    fireEvent.click(p.button('skip')!);
    expect(p.button('skip')).toBeNull();
  });
});

describe('route planner (web): save GPX track', () => {
  it('should draw no line with the switch off, an uploaded track neither', () => {
    const p = planner({ follow: false, track: null, fixedLine: [A, X, B, Y, C] });

    expect(
      screen.getByRole('switch', { name: 'Save GPX track' }).getAttribute('aria-checked'),
    ).toBe('false');
    expect(screen.getByText('Only start, goal and end are saved.')).toBeTruthy();
    expect(p.line()).toBeNull();
  });

  it('should hand the switch back to the page', () => {
    const onFollowChange = jest.fn();
    planner({ follow: true, onFollowChange });

    fireEvent.click(screen.getByRole('switch', { name: 'Save GPX track' }));

    expect(onFollowChange).toHaveBeenCalledWith(false);
  });
});

describe('route planner (web): numbers', () => {
  it('should fade the last line’s numbers until the new line has its own', async () => {
    const p = planner();
    const climb = await screen.findByTestId('planner-climb');
    await waitFor(() => expect(climb.classList).not.toContain('numbers--stale'));

    let answer: (profile: null) => void = () => {};
    jest
      .mocked(getTrackProfile)
      .mockClear()
      .mockReturnValueOnce(new Promise((r) => (answer = r)));
    p.click(X);
    p.click([7.803, 46.515]);
    // Routed (straight here), its profile still on the way: these are the numbers from before.
    await waitFor(() => expect(getTrackProfile).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Finding the way…')).toBeNull();
    expect(climb.classList).toContain('numbers--stale');

    await act(async () => answer(null));
    expect(climb.classList).not.toContain('numbers--stale');
  });
});

describe('route planner (web): how planning works (#91)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('should explain the points and the track the first time, then only on request', () => {
    const first = planner();
    expect(screen.getByTestId('planner-intro').textContent).toMatch(/Only the goal is needed/);
    fireEvent.click(first.button('intro-ok')!);
    expect(screen.queryByTestId('planner-intro')).toBeNull();
    cleanup();

    const again = planner();
    expect(screen.queryByTestId('planner-intro')).toBeNull();
    fireEvent.click(again.button('intro-toggle')!);
    expect(screen.queryByTestId('planner-intro')).not.toBeNull();
  });

  it('should come back until it was closed or a tour planned', async () => {
    planner();
    cleanup();

    // A reload with it open: still there.
    const onDone = jest.fn();
    const again = planner({ onDone });
    expect(screen.queryByTestId('planner-intro')).not.toBeNull();
    fireEvent.click(again.button('done')!);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    cleanup();

    planner();
    expect(screen.queryByTestId('planner-intro')).toBeNull();
  });

  it('should show its beginning when asked for again from out of sight, not close unseen', () => {
    const p = planner();
    const title = screen.getByText('How to plan a tour');
    const scrollIntoView = jest.fn();
    title.scrollIntoView = scrollIntoView;
    const box = (top: number, bottom: number) => () => ({ top, bottom }) as DOMRect;
    screen.getByTestId('planner-body').getBoundingClientRect = box(100, 400);

    title.getBoundingClientRect = box(-60, -30);
    fireEvent.click(p.button('intro-toggle')!);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('planner-intro')).not.toBeNull();

    title.getBoundingClientRect = box(110, 140);
    fireEvent.click(p.button('intro-toggle')!);
    expect(screen.queryByTestId('planner-intro')).toBeNull();
  });

  it('should not press the row that moves under a double tap on "Got it"', () => {
    const p = planner();
    const now = jest.spyOn(performance, 'now').mockReturnValue(1000);

    fireEvent.click(p.button('intro-ok')!);
    now.mockReturnValue(1200);
    fireEvent.click(p.button('step-start')!);
    expect(p.button('step-start')!.getAttribute('aria-pressed')).toBe('false');

    now.mockReturnValue(1500);
    fireEvent.click(p.button('step-start')!);
    expect(p.button('step-start')!.getAttribute('aria-pressed')).toBe('true');
    now.mockRestore();
  });

  it('should show the points again once closed from further down', () => {
    const p = planner();
    const body = screen.getByTestId('planner-body');
    body.scrollTop = 240;

    fireEvent.click(p.button('intro-ok')!);

    expect(body.scrollTop).toBe(0);
  });

  it('should scroll the rows alone: leaving, help and going on stay in reach', () => {
    const p = planner();
    const body = screen.getByTestId('planner-body');

    for (const id of ['planner-intro', 'planner-step-goal', 'planner-overlays', 'planner-follow'])
      expect(body.contains(screen.getByTestId(id))).toBe(true);
    for (const name of ['cancel', 'intro-toggle', 'done'])
      expect(body.contains(p.button(name)!)).toBe(false);
  });

  it('should not open by itself on a route edited from the form', () => {
    planner({ back: true });

    expect(screen.queryByTestId('planner-intro')).toBeNull();
  });
});

describe('route planner (web): kept across a reload (#40)', () => {
  const noWay = 'No path for part of it – a straight line there';

  it('should keep a leg still routing empty, never as its straight stand-in', async () => {
    const onPlan = jest.fn();
    const p = planner({ onPlan });
    const Z: LngLat = [7.803, 46.515];

    p.click(X);
    p.click(Z);

    // Kept as soon as the point moved: the legs to it are still routing.
    expect((onPlan.mock.calls[0]![0] as RoutePlan).track!.legs).toEqual([[], [], [B, Y], [Y, C]]);
    // Kept again once they routed (straight here: no ways load under test).
    await waitFor(() =>
      expect((onPlan.mock.lastCall![0] as RoutePlan).track!.legs).toEqual([
        [A, Z],
        [Z, B],
        [B, Y],
        [Y, C],
      ]),
    );
  });

  it('should say a restored straight leg found no way, as before the reload', () => {
    planner();

    expect(screen.getByText(noWay)).toBeTruthy();
  });

  it('should not call a flown way down a leg without a way', () => {
    planner({
      initial: { start: route.start, goal: route.goal, end: route.end },
      track: {
        points: [A, B, C],
        legs: [
          [A, X, B],
          [B, C],
        ],
        goal: 1,
      },
      tourTypes: ['hiking', 'paragliding'],
      legs: { ascent: ['hiking'], descent: ['paragliding'] },
    });

    expect(screen.queryByText(noWay)).toBeNull();
  });
});
