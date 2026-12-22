// Writes the AlpineMeteo stations the app reads snow depth from abroad (#88 follow-up): those that
// measure snow depth, by id with their names. Its Swiss stations are left out: they are SLF's, and
// the app reads them from SLF itself (manual stations; SLF's automatic IMIS stations are left out
// altogether, the owner, 2026-12-21: they often sit in hollows that collect more snow than exposed
// or valley places hold). The app fetches the readings themselves (`hs.json`, with position and
// height) and names a station from this list; one not in it is not used.
// `node scripts/snow-stations.mjs`; rerun when AlpineMeteo adds stations (a few times a season).
// Source: AlpineMeteo (alpinemeteo.com, Stefan Moosbrugger), data it shows as open; no licence of
// its own (2026-12-22).
import { writeFileSync } from 'node:fs';

const OUT = new URL('../src/features/conditions/data/snow-stations.json', import.meta.url);
const ALPINEMETEO = 'https://alpinemeteo.com/data';

const json = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} ${response.status}`);
  return response.json();
};
const [readings, stations] = await Promise.all([
  json(`${ALPINEMETEO}/hs.json`),
  json(`${ALPINEMETEO}/station.json`),
]);

const byId = new Map(stations.map((s) => [s._internalid, s]));
const out = {};
let swiss = 0;
for (const r of readings) {
  const station = byId.get(r._internalid);
  if (!station?._name || typeof r._hs !== 'number') continue;
  if (station._region === 'Region.Schweiz') {
    swiss += 1;
    continue;
  }
  out[r._internalid] = station._name.trim();
}
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(OUT, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`${Object.keys(sorted).length} stations, ${swiss} Swiss left out`);
