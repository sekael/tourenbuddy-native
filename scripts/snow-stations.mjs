// Writes the snow stations the app reads snow depth from (#88 follow-up): AlpineMeteo's stations
// that measure snow depth, by id with their names, leaving out SLF's IMIS stations (the owner,
// 2026-12-21: they often sit in hollows that collect more snow than exposed or valley places hold).
// The app fetches the readings themselves (`hs.json`, with position and height) and names a station
// from this list; one not in it is not used.
// `node scripts/snow-stations.mjs`; rerun when AlpineMeteo adds stations (a few times a season).
// Sources: AlpineMeteo (alpinemeteo.com, Stefan Moosbrugger), data shown as open; SLF IMIS station
// list (measurement-api.slf.ch, SLF data service terms, CC BY 4.0).
import { writeFileSync } from 'node:fs';

const OUT = new URL('../src/features/conditions/data/snow-stations.json', import.meta.url);
const ALPINEMETEO = 'https://alpinemeteo.com/data';
const IMIS = 'https://measurement-api.slf.ch/public/api/imis/stations';
/** An AlpineMeteo station this close to an IMIS one, in place and height, is that station. */
const SAME_KM = 0.4;
const SAME_M = 80;

const json = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} ${response.status}`);
  return response.json();
};
const [readings, stations, imis] = await Promise.all([
  json(`${ALPINEMETEO}/hs.json`),
  json(`${ALPINEMETEO}/station.json`),
  json(IMIS),
]);

const km = (a, b) => {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return 6371 * Math.hypot(x, (b.lat - a.lat) * rad);
};
const names = new Map(stations.map((s) => [s._internalid, s._name]));
const out = {};
let left = 0;
for (const r of readings) {
  const name = names.get(r._internalid);
  if (!name || typeof r._hs !== 'number') continue;
  const at = { lat: r._latitude, lng: r._longitude };
  if (
    imis.some(
      (i) =>
        km(at, { lat: i.lat, lng: i.lon }) < SAME_KM &&
        Math.abs(i.elevation - r._altitude) < SAME_M,
    )
  ) {
    left += 1;
    continue;
  }
  out[r._internalid] = name.trim();
}
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(OUT, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`${Object.keys(sorted).length} stations, ${left} IMIS left out`);
