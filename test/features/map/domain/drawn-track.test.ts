import type { LngLat } from '@/features/map/domain/entities/trail';
import {
  draggedLine,
  drawnEnds,
  goalShare,
  legsAlong,
  reversed,
  routeStops,
  trackFromLine,
  trackLine,
  withGoal,
} from '@/features/map/domain/drawn-track';

describe('drawnTrack', () => {
  it('should be a lone point before the first leg, and join legs without doubling their shared point', () => {
    expect(trackLine({ points: [[8, 46]], legs: [] })).toEqual([[8, 46]]);
    expect(
      trackLine({
        points: [
          [8, 46],
          [8.1, 46],
          [8.2, 46],
        ],
        legs: [
          [
            [8, 46],
            [8.1, 46],
          ],
          [
            [8.1, 46],
            [8.2, 46],
          ],
        ],
      }),
    ).toEqual([
      [8, 46],
      [8.1, 46],
      [8.2, 46],
    ]);
  });

  it('should keep a long wiggly line exactly while capping the points to drag', () => {
    const line: LngLat[] = Array.from({ length: 400 }, (_, i) => [
      8 + i * 0.001,
      46 + Math.sin(i / 3) * 0.002,
    ]);
    const track = trackFromLine(line, 10);
    expect(track.points.length).toBeLessThanOrEqual(10);
    expect(track.points[0]).toEqual(line[0]);
    expect(track.points.at(-1)).toEqual(line.at(-1));
    expect(trackLine(track)).toEqual(line);
  });

  it('should take a one-point line as a lone point without legs', () => {
    expect(trackFromLine([[8, 46]])).toEqual({ points: [[8, 46]], legs: [] });
  });

  it("should make the line's vertex nearest a goal off its points a point of its own, splitting that leg", () => {
    const leg: LngLat[] = [
      [8, 46],
      [8.003, 46],
      [8.005, 46.001],
      [8.01, 46],
    ];
    const track = withGoal(
      {
        points: [
          [8, 46],
          [8.01, 46],
        ],
        legs: [leg],
      },
      [8.005, 46.0011],
    )!;
    expect(track.goal).toBe(1);
    expect(track.points).toEqual([
      [8, 46],
      [8.005, 46.001],
      [8.01, 46],
    ]);
    expect(trackLine(track)).toEqual(leg);
  });

  it('should find no route through a goal the line passes far off', () => {
    expect(
      withGoal(
        {
          points: [
            [8, 46],
            [8.01, 46],
          ],
          legs: [
            [
              [8, 46],
              [8.01, 46],
            ],
          ],
        },
        [8.005, 46.01],
      ),
    ).toBeNull();
  });

  it('should have no start for a line that sets off at its goal, nor an end for one that stops there', () => {
    expect(
      routeStops({
        points: [
          [8, 46],
          [8.1, 46],
        ],
        legs: [],
        goal: 0,
      }),
    ).toMatchObject({ start: null, end: [8.1, 46] });
    expect(
      routeStops({
        points: [
          [8, 46],
          [8.1, 46],
        ],
        legs: [],
        goal: 1,
      }),
    ).toMatchObject({ start: [8, 46], end: null });
  });
});

describe('drawnEnds', () => {
  // A saved track (no goal marked): from the valley A up to the summit G, on to the village C.
  const A: LngLat = [7.8, 46.5];
  const G: LngLat = [7.81, 46.52];
  const C: LngLat = [7.83, 46.5];
  const goal = { lng: G[0], lat: G[1] };
  const track = (...points: LngLat[]) => ({
    points,
    legs: points.slice(1).map((p, i) => [points[i]!, p]),
  });

  it("should take a saved track's ends as start and end, whatever start the tour had", () => {
    expect(drawnEnds(track(A, G, C), goal)).toEqual({ start: A, end: C });
  });

  it('should leave no end where the line stops at the goal, and end a loop at its start', () => {
    expect(drawnEnds(track(A, G), goal)).toEqual({ start: A, end: null });
    expect(drawnEnds(track(A, G, [7.8001, 46.5001]), goal)).toEqual({ start: A, end: A });
  });

  it("should take a route's stops when it marks its goal, and nothing from a lone point", () => {
    expect(drawnEnds({ ...track(G, C), goal: 0 }, goal)).toEqual({ start: null, end: C });
    expect(drawnEnds(track(A), goal)).toEqual({ start: null, end: null });
  });
});

describe('legsAlong', () => {
  // A loop: out east over a detour north, back along the bottom to the start.
  const line: LngLat[] = [
    [7.8, 46.5],
    [7.81, 46.51],
    [7.82, 46.5],
    [7.81, 46.49],
    [7.8, 46.5],
  ];

  it('should cut a loop at its start, goal and end, keeping the detour', () => {
    const legs = legsAlong(line, [
      [7.8, 46.5],
      [7.82, 46.5],
      [7.8, 46.5],
    ]);

    expect(legs).toEqual([
      [
        [7.8, 46.5],
        [7.81, 46.51],
        [7.82, 46.5],
      ],
      [
        [7.82, 46.5],
        [7.81, 46.49],
        [7.8, 46.5],
      ],
    ]);
  });

  it('should give up when a stop lies off the line', () => {
    expect(
      legsAlong(line, [
        [7.8, 46.5],
        [7.9, 46.6],
      ]),
    ).toBeNull();
  });
});

describe('draggedLine', () => {
  // Start → goal along a bend, goal → end straight.
  const legs: LngLat[][] = [
    [
      [8, 46],
      [8.05, 46.02],
      [8.1, 46],
    ],
    [
      [8.1, 46],
      [8.2, 46],
    ],
  ];
  const finger: LngLat = [8.12, 46.05];

  it('should run both legs of a dragged middle point straight through the finger', () => {
    expect(draggedLine(legs, { point: 1 }, finger)).toEqual([[8, 46], finger, [8.2, 46]]);
  });

  it('should move only the one leg of a dragged first or last point', () => {
    expect(draggedLine(legs, { point: 0 }, finger)).toEqual([finger, [8.1, 46], [8.2, 46]]);
    expect(draggedLine(legs, { point: 2 }, finger)).toEqual([
      [8, 46],
      [8.05, 46.02],
      [8.1, 46],
      finger,
    ]);
  });

  it('should bend only the pulled leg through the finger, keeping both its ends', () => {
    expect(draggedLine(legs, { leg: 0 }, finger)).toEqual([[8, 46], finger, [8.1, 46], [8.2, 46]]);
  });

  it('should give no line before there is a leg (a lone goal)', () => {
    expect(draggedLine([], { point: 0 }, finger)).toEqual([]);
  });
});

describe('goalShare', () => {
  const [a, b, c]: LngLat[] = [
    [7.8, 46.5],
    [7.81, 46.5],
    [7.83, 46.5],
  ];
  const legs = [
    [a, b],
    [b, c],
  ];

  it('should measure the way to the goal as a share of the whole line', () => {
    expect(goalShare({ points: [a, b, c], legs, goal: 1 })).toBeCloseTo(1 / 3, 2);
  });

  it('should have no share without a way on from the goal, or without a goal', () => {
    expect(goalShare({ points: [a, b, c], legs, goal: 2 })).toBeNull();
    expect(goalShare({ points: [a, b, c], legs })).toBeNull();
  });

  it('should turn a saved track, which names no goal, at its point nearest the tour goal', () => {
    // Out and back: up to c, back to a.
    const outAndBack = {
      points: [a, c, a],
      legs: [
        [a, b, c],
        [c, b, a],
      ] as LngLat[][],
    };
    expect(goalShare(outAndBack, { lng: 7.83, lat: 46.5 })).toBeCloseTo(0.5, 2);
    // A drawing that names its goal keeps it, wherever the tour goal lies.
    expect(goalShare({ points: [a, b, c], legs, goal: 1 }, { lng: 7.83, lat: 46.5 })).toBeCloseTo(
      1 / 3,
      2,
    );
  });
});

describe('reversed', () => {
  const [A, B, C, D]: LngLat[] = [
    [7.8, 46.5],
    [7.81, 46.51],
    [7.82, 46.5],
    [7.83, 46.49],
  ];
  // A wiggly first leg: its inner vertex must run backwards too.
  const traverse = {
    points: [A, B, C, D],
    legs: [
      [A, [7.805, 46.502] as LngLat, B],
      [B, C],
      [C, D],
    ],
    goal: 1,
  };

  it('should run every leg the other way, the goal kept on its point', () => {
    expect(reversed(traverse)).toEqual({
      points: [D, C, B, A],
      legs: [[D, C], [C, B], [B, [7.805, 46.502], A]],
      goal: 2,
    });
    expect(trackLine(reversed(traverse))).toEqual([...trackLine(traverse)].reverse());
  });

  it('should make a line that set off at its goal end there, and the other way round', () => {
    const fromGoal = { ...traverse, goal: 0 };
    expect(reversed(fromGoal).goal).toBe(3);
    expect(routeStops({ ...reversed(fromGoal), goal: 3 })).toMatchObject({ start: D, end: null });
    expect(reversed({ ...traverse, goal: 3 }).goal).toBe(0);
  });

  it('should run a loop the other way round, from the same start', () => {
    const loop = { points: [A, B, C, A], legs: [[A, B], [B, C], [C, A]], goal: 1 };
    expect(reversed(loop)).toEqual({
      points: [A, C, B, A],
      legs: [[A, C], [C, B], [B, A]],
      goal: 2,
    });
  });

  it('should keep a line without a goal without one, and a single leg whole', () => {
    expect(reversed({ points: [A, B], legs: [[A, B]] })).toEqual({ points: [B, A], legs: [[B, A]] });
  });

  it('should be its own inverse, leaving the original untouched', () => {
    const copy = JSON.parse(JSON.stringify(traverse));
    expect(reversed(reversed(traverse))).toEqual(traverse);
    expect(traverse).toEqual(copy);
  });
});
