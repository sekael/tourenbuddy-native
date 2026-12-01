const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export class GpxParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GpxParseError';
  }
}

export class GpxFileTooLargeError extends Error {
  constructor() {
    super(`GPX file must be smaller than 5 MB`);
    this.name = 'GpxFileTooLargeError';
  }
}

/** What a GPX can be read from: a picked file or a downloaded body. */
export type GpxSource = { size: number; text(): Promise<string> };

/**
 * Parses a GPX file into a GeoJSON FeatureCollection.
 *
 * @throws {GpxFileTooLargeError} if the file exceeds 5 MB
 * @throws {GpxParseError} if the file is not valid GPX XML
 */
export async function parseGpxFile(file: GpxSource): Promise<GeoJSON.FeatureCollection> {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new GpxFileTooLargeError();
  }
  return parseGpxText(await file.text());
}

type Line = GeoJSON.Position[];

const broken = () => new GpxParseError('Invalid XML in GPX file');

/** The number in attribute `name` of the tag `head` (`lat="46.5"`), NaN without one. */
function attribute(head: string, name: string): number {
  let at = head.indexOf(`${name}=`);
  // Preceded by whitespace: `lat=`, not the end of another attribute's name.
  while (at > 0 && !' \t\r\n'.includes(head[at - 1]!)) at = head.indexOf(`${name}=`, at + 1);
  if (at <= 0) return NaN;
  const open = at + name.length + 1;
  const close = head.indexOf(head[open]!, open + 1);
  return close < 0 ? NaN : Number.parseFloat(head.slice(open + 1, close));
}

/**
 * Parses GPX text into what the app reads of it: each track's segments and each route as lines of
 * `[lon, lat]` or `[lon, lat, ele]` (tracks first, as `@tmcw/togeojson` gave them; a line under
 * two points dropped). Names, times, waypoints and device extensions are skipped.
 *
 * One forward walk from tag to tag with `indexOf`: linear in the file's size. Not a document
 * parser and no regular expression over the whole text: Hermes runs a lazy `[\s\S]*?` in
 * quadratic time, and the old strip-then-xmldom parse kept a 5 MB recording loading for minutes
 * with the app frozen (fast-gpx-loading).
 * ponytail: checks only the nesting the app relies on (segments, routes, points, `</gpx>`), not
 * full XML well-formedness.
 */
export function parseGpxText(text: string): GeoJSON.FeatureCollection {
  const tracks: GeoJSON.Feature[] = [];
  const routes: GeoJSON.Feature[] = [];
  let segments: Line[] | null = null; // the open <trk>'s
  let line: Line | null = null; // the open <trkseg> or <rte>
  let inRoute = false;
  let closed = false;

  let i = text.indexOf('<');
  while (i >= 0) {
    // Comments and CDATA may hold '<' and '>': skip them whole.
    if (text.startsWith('<!--', i) || text.startsWith('<![CDATA[', i)) {
      const close = text.indexOf(text[i + 2] === '-' ? '-->' : ']]>', i);
      if (close < 0) throw broken();
      i = text.indexOf('<', close);
      continue;
    }
    const end = text.indexOf('>', i);
    if (end < 0) throw broken();
    const closing = text[i + 1] === '/';
    let j = closing ? i + 2 : i + 1;
    while (j < end && !' \t\r\n/'.includes(text[j]!)) j++;
    const name = text.slice(closing ? i + 2 : i + 1, j);

    if (name === 'trkpt' || name === 'rtept') {
      if (closing) throw broken(); // a closing tag without its opening one
      const head = text.slice(i, end);
      let next = end + 1;
      let ele = NaN;
      if (text[end - 1] !== '/') {
        const close = text.indexOf(`</${name}>`, end);
        if (close < 0) throw broken();
        // Searched in the point's own body: from `end` in the whole text, a file without heights
        // would scan to its end for every point (quadratic again).
        const body = text.slice(end + 1, close);
        const at = body.indexOf('<ele>');
        if (at >= 0) ele = Number.parseFloat(body.slice(at + 5));
        next = close + name.length + 3;
      }
      const [lon, lat] = [attribute(head, 'lon'), attribute(head, 'lat')];
      if (line && !Number.isNaN(lon) && !Number.isNaN(lat)) {
        line.push(Number.isNaN(ele) ? [lon, lat] : [lon, lat, ele]);
      }
      i = text.indexOf('<', next);
      continue;
    }

    if (name === 'trk') {
      if (closing) {
        if (!segments || line) throw broken();
        if (segments.length) {
          tracks.push({
            type: 'Feature',
            properties: {},
            geometry:
              segments.length === 1
                ? { type: 'LineString', coordinates: segments[0]! }
                : { type: 'MultiLineString', coordinates: segments },
          });
        }
        segments = null;
      } else {
        if (segments || line) throw broken();
        segments = [];
      }
    } else if (name === 'trkseg') {
      if (!segments) throw broken();
      if (closing) {
        if (!line) throw broken();
        if (line.length > 1) segments.push(line);
        line = null;
      } else {
        if (line) throw broken();
        line = [];
      }
    } else if (name === 'rte') {
      if (closing) {
        if (!inRoute || !line) throw broken();
        if (line.length > 1) {
          routes.push({
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: line },
          });
        }
        line = null;
        inRoute = false;
      } else {
        if (segments || line) throw broken();
        line = [];
        inRoute = true;
      }
    } else if (name === 'gpx' && closing) {
      closed = true;
    }
    i = text.indexOf('<', end);
  }

  if (!closed || segments || line) throw broken();
  const features = [...tracks, ...routes];
  if (features.length === 0) {
    throw new GpxParseError('GPX file contains no track data');
  }
  return { type: 'FeatureCollection', features };
}
