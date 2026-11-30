import {
  GpxFileTooLargeError,
  GpxParseError,
  parseGpxFile,
  parseGpxText,
} from '@/features/tours/data/services/gpx-parser';

const MINIMAL_GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test">
  <trk>
    <name>Test Track</name>
    <trkseg>
      <trkpt lat="46.8" lon="8.2"><ele>500</ele></trkpt>
      <trkpt lat="46.9" lon="8.3"><ele>600</ele></trkpt>
      <trkpt lat="47.0" lon="8.4"><ele>700</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

function makeFile(content: string, name = 'track.gpx', type = 'application/gpx+xml'): File {
  return new File([content], name, { type });
}

function makeOversizedFile(): File {
  const fiveMBPlusOne = 5 * 1024 * 1024 + 1;
  const buf = new Uint8Array(fiveMBPlusOne).fill(32);
  return new File([buf], 'big.gpx', { type: 'application/gpx+xml' });
}

describe('parseGpxFile', () => {
  it('should parse a valid GPX file into a GeoJSON FeatureCollection', async () => {
    const file = makeFile(MINIMAL_GPX);
    const result = await parseGpxFile(file);

    expect(result.type).toBe('FeatureCollection');
    expect(result.features.length).toBeGreaterThan(0);
  });

  it('should throw GpxFileTooLargeError when file exceeds 5 MB', async () => {
    const file = makeOversizedFile();
    await expect(parseGpxFile(file)).rejects.toThrow(GpxFileTooLargeError);
  });

  it('should throw GpxParseError for invalid XML', async () => {
    const file = makeFile('<this is not valid xml<<<');
    await expect(parseGpxFile(file)).rejects.toThrow(GpxParseError);
  });

  it('should throw GpxParseError for valid XML that is not GPX (no track data)', async () => {
    const file = makeFile('<?xml version="1.0"?><root><item>hello</item></root>');
    await expect(parseGpxFile(file)).rejects.toThrow(GpxParseError);
  });

  it('should include LineString geometry for a track segment', async () => {
    const file = makeFile(MINIMAL_GPX);
    const result = await parseGpxFile(file);

    const lineFeature = result.features.find((f) => f.geometry?.type === 'LineString');
    expect(lineFeature).toBeDefined();
  });
});

/** A watch's recording: a time and the heart rate on every point, indented as watches write it. */
function recordedGpx(points: number, ele = true) {
  const pts = Array.from({ length: points }, (_, i) =>
    [
      `      <trkpt lat="${(46.3 + i * 1e-5).toFixed(7)}" lon="${(7.8 + i * 1e-5).toFixed(7)}">`,
      ele ? `        <ele>${1500 + i * 0.1}</ele>` : '',
      `        <time>2026-09-12T06:${String(Math.floor(i / 60) % 60).padStart(2, '0')}:00Z</time>`,
      '        <extensions>',
      '          <gpxtpx:TrackPointExtension>',
      `            <gpxtpx:hr>${140 + (i % 20)}</gpxtpx:hr>`,
      '          </gpxtpx:TrackPointExtension>',
      '        </extensions>',
      '      </trkpt>',
    ].join('\n'),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx creator="Garmin Connect" version="1.1" xmlns="http://www.topografix.com/GPX/1/1"
  xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <metadata><time>2026-09-12T06:30:00Z</time></metadata>
  <trk>
    <name>Gross Bigerhorn</name>
    <extensions><gpxx:TrackExtension><gpxx:DisplayColor>Red</gpxx:DisplayColor></gpxx:TrackExtension></extensions>
    <trkseg>
${pts.join('\n')}
    </trkseg>
    <trkseg>
      <trkpt lat="46.4" lon="7.9"><ele>2000</ele><time>2026-09-12T09:00:00Z</time></trkpt>
      <trkpt lat="46.41" lon="7.91"><time>2026-09-12T09:01:00Z</time></trkpt>
    </trkseg>
  </trk>
</gpx>`;
}

describe('parseGpxText with a recorded track', () => {
  it('should read every point of a recording, heights and pieces as they are', () => {
    const [track, ...rest] = parseGpxText(recordedGpx(3)).features;
    expect(rest).toEqual([]);
    expect(track!.properties?.name).toBe('Gross Bigerhorn');
    expect(track!.geometry).toEqual({
      type: 'MultiLineString',
      coordinates: [
        [
          [7.8, 46.3, 1500],
          [7.80001, 46.30001, 1500.1],
          [7.80002, 46.30002, 1500.2],
        ],
        [
          [7.9, 46.4, 2000],
          [7.91, 46.41],
        ],
      ],
    });
  });

  it('should keep a point without a height without one', () => {
    const [track] = parseGpxText(recordedGpx(2, false)).features;
    const [first] = (track!.geometry as GeoJSON.MultiLineString).coordinates;
    expect(first).toEqual([
      [7.8, 46.3],
      [7.80001, 46.30001],
    ]);
  });

  it('should leave the recording’s times and heart rates behind, which nothing shows', () => {
    const [track] = parseGpxText(recordedGpx(2)).features;
    expect(JSON.stringify(track!.properties)).not.toMatch(/heart|times|hr|2026/);
  });

  it('should still refuse a broken recording', () => {
    expect(() => parseGpxText(recordedGpx(2).replace('</trkseg>', ''))).toThrow(GpxParseError);
  });
});
