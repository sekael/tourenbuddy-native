import { haversineMeters } from '@/core/utils/haversine';

import type { LngLat } from './entities/trail';

/**
 * A place along a line's profile: where it is, how far from the start (in metres and as a share of
 * the line), and how high.
 */
export type ProfileSpot = { point: LngLat; distance: number; share: number; height: number };

/** A spot a finger or the mouse is on, in the colour of the track's activity there. */
export type ScrubSpot = ProfileSpot & { color: string };

/** The map's dot for a scrubbed spot: where, and in which colour. */
export type TrackCursor = Pick<ScrubSpot, 'point' | 'color'>;

/** Metres from the line's start to each of its points. */
export function alongOf(line: readonly LngLat[]): number[] {
  const along = line.length ? [0] : [];
  for (let i = 1; i < line.length; i++)
    along.push(along[i - 1]! + haversineMeters(line[i - 1]!, line[i]!));
  return along;
}

/** The first index from `from` on whose distance reaches `d`; the last index when none does. */
function reaching(along: readonly number[], d: number, from: number): number {
  let [lo, hi] = [from, along.length - 1];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (along[mid]! < d) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * The spot `distance` metres along `line` (tour-info-extended "Elevation profile in the tour
 * sheet"): its place on the line, and its height between the nearest points that have one. Null
 * when the line has fewer than two heights. `along` (`alongOf(line)`) is the line's distances,
 * measured once: a finger on the profile asks many times a second, and a recorded track has tens
 * of thousands of points.
 */
export function profileSpot(
  line: readonly LngLat[],
  heights: readonly (number | null)[],
  distance: number,
  along: readonly number[] = alongOf(line),
): ProfileSpot | null {
  if (line.length < 2) return null;
  const has = (k: number) => heights[k] != null;
  const first = line.findIndex((_, k) => has(k));
  let last = line.length - 1;
  while (last >= 0 && !has(last)) last--;
  if (first < 0 || first === last) return null;

  const total = along.at(-1)!;
  const d = Math.min(Math.max(distance, 0), total);
  const i = reaching(along, d, 1);
  const [a, b] = [line[i - 1]!, line[i]!];
  const leg = along[i]! - along[i - 1]!;
  const t = leg > 0 ? (d - along[i - 1]!) / leg : 0;
  const point: LngLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  // The first height at or past the spot, and the one before it; before the first or past the
  // last height, the nearest one holds.
  let hi = reaching(along, d, 0);
  while (hi < last && !has(hi)) hi++;
  if (!has(hi)) hi = last;
  let lo = hi - 1;
  while (lo >= first && !has(lo)) lo--;
  if (lo < first) lo = hi;
  const [loH, hiH] = [heights[lo]!, heights[hi]!];
  const span = along[hi]! - along[lo]!;
  const height =
    span > 0 ? loH + (hiH - loH) * Math.min(Math.max((d - along[lo]!) / span, 0), 1) : hiH;
  return { point, distance: d, share: total > 0 ? d / total : 0, height };
}

/** Most points a profile draws: a few per point of a phone-wide chart, whatever the track. */
export const PROFILE_POINTS = 600;

/** A point the profile draws: metres from the start, and its height. */
export type Station = { d: number; h: number };

/**
 * What a profile draws of a line (tour-info-extended "Elevation profile in the tour sheet"): its
 * distances (`along`, for `profileSpot`), the points with a height as stations, at most `max`
 * of them, and the lowest and highest height. A recorded track has a point every second or two,
 * far more than a chart is wide: past `max`, each stretch of the way keeps its lowest and highest
 * point (and the ends stay), so no summit or dip goes missing and the distances stay the track's
 * own. Null when the line has fewer than two heights.
 */
export function profileStations(
  line: readonly LngLat[],
  heights: readonly (number | null)[],
  max = PROFILE_POINTS,
): { along: number[]; stations: Station[]; low: number; high: number } | null {
  const along = alongOf(line);
  const known: Station[] = [];
  let [low, high] = [Infinity, -Infinity];
  line.forEach((_, i) => {
    const h = heights[i];
    if (h == null) return;
    known.push({ d: along[i]!, h });
    low = Math.min(low, h);
    high = Math.max(high, h);
  });
  if (known.length < 2) return null;
  return { along, stations: thinned(known, max), low, high };
}

/** The ends, and each stretch's lowest and highest station in their order: at most `max`. */
function thinned(stations: Station[], max: number): Station[] {
  if (stations.length <= max) return stations;
  const [first, last] = [stations[0]!, stations.at(-1)!];
  const stretches = Math.max(1, Math.floor((max - 2) / 2));
  const width = (last.d - first.d) / stretches;
  const kept = [first];
  let i = 1;
  for (let s = 1; s <= stretches; s++) {
    const end = s === stretches ? Infinity : first.d + width * s;
    let [lo, hi] = [-1, -1];
    for (; i < stations.length - 1 && stations[i]!.d <= end; i++) {
      if (lo < 0 || stations[i]!.h < stations[lo]!.h) lo = i;
      if (hi < 0 || stations[i]!.h > stations[hi]!.h) hi = i;
    }
    if (lo < 0) continue;
    kept.push(stations[Math.min(lo, hi)]!);
    if (lo !== hi) kept.push(stations[Math.max(lo, hi)]!);
  }
  kept.push(last);
  return kept;
}

/** A track's lines end to end with their heights, for its profile; null with fewer than two. */
export function trackProfile(
  lines: readonly (readonly number[])[][],
): { line: LngLat[]; heights: (number | null)[] } | null {
  const points = lines.flat();
  const heights = points.map((p) => (typeof p[2] === 'number' ? p[2] : null));
  if (heights.filter((h) => h !== null).length < 2) return null;
  return { line: points.map((p) => [p[0]!, p[1]!] as LngLat), heights };
}

/**
 * Where the cursor's label sits: a box beside the cursor line (right of it in the chart's left
 * half, else left), kept inside `[left, right]`. Its width is estimated from the text (an 11 pt
 * label of digits), so the box behind it hides the line and keeps it legible.
 */
export function cursorLabelBox(
  x: number,
  text: string,
  left: number,
  right: number,
): { x: number; width: number } {
  const width = Math.ceil(text.length * 6.2) + 10;
  const beside = x < (left + right) / 2 ? x + 6 : x - 6 - width;
  return { x: Math.min(Math.max(beside, left), right - width), width };
}
