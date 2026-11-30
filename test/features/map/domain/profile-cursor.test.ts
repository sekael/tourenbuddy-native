import { haversineMeters } from '@/core/utils/haversine';
import type { LngLat } from '@/features/map/domain/entities/trail';
import {
  alongOf,
  cursorLabelBox,
  PROFILE_POINTS,
  profileSpot,
  profileStations,
  trackProfile,
} from '@/features/map/domain/profile-cursor';

const line: LngLat[] = [
  [7.8, 46.5],
  [7.81, 46.5],
  [7.82, 46.5],
];
const leg = haversineMeters(line[0]!, line[1]!);

describe('profileSpot', () => {
  it('should place the spot between two points and give the height between theirs', () => {
    const spot = profileSpot(line, [1000, 1200, 1100], leg / 2)!;
    expect(spot.point[0]).toBeCloseTo(7.805, 5);
    expect(spot.point[1]).toBeCloseTo(46.5, 5);
    expect(spot.height).toBeCloseTo(1100, 0);
    expect(spot.distance).toBeCloseTo(leg / 2, 3);
    // A quarter of the way along a line of two equal legs.
    expect(spot.share).toBeCloseTo(0.25, 3);
  });

  it('should hold to the line’s ends for a finger left of the start or right of the end', () => {
    expect(profileSpot(line, [1000, 1200, 1100], -50)!.point).toEqual(line[0]);
    const past = profileSpot(line, [1000, 1200, 1100], leg * 5)!;
    expect(past.point[0]).toBeCloseTo(7.82, 6);
    expect(past.height).toBe(1100);
    expect(past.distance).toBeCloseTo(leg * 2, 3);
  });

  it('should bridge a point without a height with its neighbours’ heights', () => {
    expect(profileSpot(line, [1000, null, 1200], leg)!.height).toBeCloseTo(1100, 0);
  });

  it('should keep the nearest height beyond the last point that has one', () => {
    expect(profileSpot(line, [1000, 1200, null], leg * 1.5)!.height).toBe(1200);
  });

  it('should give nothing for a line with fewer than two heights', () => {
    expect(profileSpot(line, [1000, null, null], leg)).toBeNull();
    expect(profileSpot([line[0]!], [1000], 0)).toBeNull();
  });
});

/** A recorded run: a point a second, up a valley and back, with GPS noise in place and height. */
function recorded(points: number) {
  const line: LngLat[] = [];
  const heights: (number | null)[] = [];
  for (let i = 0; i < points; i++) {
    const up = i < points / 2 ? i : points - i;
    line.push([7.8 + i * 0.00002 + (i % 3) * 0.000004, 46.3 + up * 0.00001]);
    heights.push(1500 + up * 0.3 + ((i * 7) % 5) - 2);
  }
  // The summit and the lowest dip each a single point, as a watch records them.
  heights[Math.floor(points / 2)] = 9000;
  heights[1234] = 900;
  return { line, heights };
}

describe('profileStations', () => {
  const { line, heights } = recorded(30_000);
  const shape = profileStations(line, heights)!;

  it('should draw a recorded track in a few hundred points, keeping its ends, summit and dip', () => {
    expect(shape.stations.length).toBeLessThanOrEqual(PROFILE_POINTS);
    expect(shape.stations[0]).toEqual({ d: 0, h: heights[0] });
    const along = alongOf(line);
    expect(shape.stations.at(-1)).toEqual({ d: along.at(-1), h: heights.at(-1) });
    expect(shape.stations.map((s) => s.h)).toEqual(expect.arrayContaining([9000, 900]));
    expect([shape.low, shape.high]).toEqual([900, 9000]);
  });

  it('should keep the stations in order along the track, at the track’s own distances', () => {
    const along = new Set(alongOf(line));
    shape.stations.forEach((s, i) => {
      expect(along.has(s.d)).toBe(true);
      if (i > 0) expect(s.d).toBeGreaterThanOrEqual(shape.stations[i - 1]!.d);
    });
  });

  it('should keep a short line whole and skip its points without a height', () => {
    expect(profileStations(line.slice(0, 3), [1000, null, 1200])!.stations.map((s) => s.h)).toEqual(
      [1000, 1200],
    );
  });

  it('should draw nothing with fewer than two heights', () => {
    expect(profileStations(line.slice(0, 3), [null, 1000, null])).toBeNull();
    expect(profileStations([], [])).toBeNull();
  });

  it('should find the spot a plain walk along the line finds, heights missing here and there', () => {
    const gappy = heights.map((h, i) => (i % 97 === 0 || i < 3 || i > 29_990 ? null : h));
    const along = alongOf(line);
    const ds = [-10, 0, 1, along[2]!, along[97]!, along[98]! - 0.01, 1234.5, along.at(-5)!, 1e9];
    for (const d of ds) {
      expect(profileSpot(line, gappy, d, shape.along)).toEqual(walkedSpot(line, gappy, d));
    }
  });
});

/** The spot found by walking the line point by point (the scrub before it searched). */
function walkedSpot(line: LngLat[], heights: (number | null)[], distance: number) {
  const along = alongOf(line);
  const d = Math.min(Math.max(distance, 0), along.at(-1)!);
  const known = along
    .map((at, i) => ({ at, h: heights[i] }))
    .filter((s): s is { at: number; h: number } => s.h != null);
  let i = 1;
  while (i < line.length - 1 && along[i]! < d) i++;
  const [a, b] = [line[i - 1]!, line[i]!];
  const leg = along[i]! - along[i - 1]!;
  const t = leg > 0 ? (d - along[i - 1]!) / leg : 0;
  let j = known.findIndex((s) => s.at >= d);
  if (j === -1) j = known.length - 1;
  const [lo, hi] = [known[Math.max(0, j - 1)]!, known[j]!];
  const span = hi.at - lo.at;
  return {
    point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
    distance: d,
    share: d / along.at(-1)!,
    height: span > 0 ? lo.h + (hi.h - lo.h) * Math.min(Math.max((d - lo.at) / span, 0), 1) : hi.h,
  };
}

describe('trackProfile', () => {
  it('should join a track’s pieces end to end with their heights', () => {
    const shape = trackProfile([
      [
        [7.8, 46.5, 1000],
        [7.81, 46.5, 1100],
      ],
      [
        [7.82, 46.5],
        [7.83, 46.5, 1300],
      ],
    ])!;
    expect(shape.line).toEqual([
      [7.8, 46.5],
      [7.81, 46.5],
      [7.82, 46.5],
      [7.83, 46.5],
    ]);
    expect(shape.heights).toEqual([1000, 1100, null, 1300]);
  });

  it('should give no profile for a track without heights', () => {
    expect(
      trackProfile([
        [
          [7.8, 46.5],
          [7.81, 46.5, 1000],
        ],
      ]),
    ).toBeNull();
  });
});

describe('cursorLabelBox', () => {
  const text = '1647 m · 5.9 km';

  it('should sit right of the cursor in the chart’s left half and left of it in the right half', () => {
    const left = cursorLabelBox(100, text, 44, 316);
    expect(left.x).toBe(106);
    const right = cursorLabelBox(250, text, 44, 316);
    expect(right.x + right.width).toBe(244);
  });

  it('should stay inside the chart at its ends', () => {
    const box = cursorLabelBox(300, 'a much longer label · 120.5 km', 44, 316);
    expect(box.x).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(316);
  });
});
