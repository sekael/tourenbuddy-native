// Writes the heights of MeteoSwiss's local forecast places the app bundles (#88, O-10): the link to a
// tour's local forecast names its place as MeteoSwiss does ("Lütschental (712 m)").
// `node scripts/meteoswiss-heights.mjs`; rerun when MeteoSwiss adds places (rare: a place without a
// height is then named without one).
// Source: MeteoSwiss, Open Government Data (local forecasting), terms: opendata.swiss "open use".
import { writeFileSync } from 'node:fs';

const OUT = new URL('../src/features/conditions/data/meteoswiss-heights.json', import.meta.url);
const SOURCE =
  'https://data.geo.admin.ch/ch.meteoschweiz.ogd-local-forecasting/ogd-local-forecasting_meta_point.csv';
const POSTAL_CODE_CENTRE = '2';

const response = await fetch(SOURCE);
if (!response.ok) throw new Error(`MeteoSwiss ${response.status}`);
// Latin-1, `;`-separated, a header row.
const [header, ...rows] = new TextDecoder('latin1')
  .decode(await response.arrayBuffer())
  .trim()
  .split(/\r?\n/);
const columns = header.split(';');
const at = (name) => columns.indexOf(name);
const heights = {};
for (const row of rows) {
  const cells = row.split(';');
  if (cells[at('point_type_id')] !== POSTAL_CODE_CENTRE) continue;
  // The point id is the postal code and swisstopo's additional digits: 381600 Lütschental.
  heights[cells[at('point_id')]] = Math.round(Number(cells[at('point_height_masl')]));
}
writeFileSync(OUT, `${JSON.stringify(heights, null, 2)}\n`);
console.log(`${Object.keys(heights).length} places`);
