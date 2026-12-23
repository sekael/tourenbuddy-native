// Writes the SLF avalanche warning regions' outlines the app bundles (#88, docs/recommendations.md):
// `node scripts/slf-regions.mjs`. Rerun when the SLF changes its regions (rare); the bulletin then
// names region ids the app doesn't know, which show as "no danger level".
// Source: WSL Institute for Snow and Avalanche Research SLF, CC BY 4.0.
import { writeFileSync } from 'node:fs';

const OUT = new URL('../src/features/conditions/data/slf-regions.json', import.meta.url);
const TOLERANCE = 0; // no simplifying: summits often lie on a region border (Titlis)

function simplify(points) {
  if (points.length < 4) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  let worst = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i];
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy) || 1e-12;
    const distance = Math.abs(dy * px - dx * py + bx * ay - by * ax) / length;
    if (distance > worst) [worst, index] = [distance, i];
  }
  if (worst <= TOLERANCE) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, index + 1)).slice(0, -1), ...simplify(points.slice(index))];
}

const round = ([lng, lat]) => [Number(lng.toFixed(4)), Number(lat.toFixed(4))];
const ring = (r) => {
  const out = simplify(r.map(round));
  return out.length >= 4 ? out : r.map(round);
};

const response = await fetch('https://aws.slf.ch/api/bulletin/caaml/de/geojson');
if (!response.ok) throw new Error(`SLF ${response.status}`);
const { features } = await response.json();
const regions = {};
for (const { geometry, properties } of features) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const { regionID } of properties.regions)
    regions[regionID] = polygons.map((rings) => rings.map(ring));
}
const sorted = Object.fromEntries(Object.entries(regions).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(OUT, `${JSON.stringify(sorted)}\n`);
console.log(`${Object.keys(sorted).length} regions → ${OUT.pathname}`);
