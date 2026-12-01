# Design

## Context

`parseGpxText` strips `<extensions>…</extensions>` and `<time>` with
`/<extensions>[\s\S]*?<\/extensions>|…/g`, then parses with `@xmldom/xmldom` and converts with
`@tmcw/togeojson`. Measured on the Hermes CLI with synthetic Garmin recordings:

| step | 0.9 MB | 1.8 MB |
|---|---|---|
| lazy `[\s\S]*?` strip | 8.9 s | 36 s |
| `<time>` strip (no lazy group) | 8 ms | 16 ms |
| `indexOf` scan of every point | 7 ms | 12 ms |

Hermes' regex engine runs the lazy `[\s\S]*?` group in time quadratic in the input. V8 (Chrome, Node)
does not, which is why desktop benchmarks showed under a second.

## Goals / Non-Goals

**Goals:** a linear parse with the same output for what the app reads (`trackLines`, heights).

**Non-Goals:** precomputing tracks at sign-in; moving the parse off the JS thread (needs a worklet
or native module; unnecessary at this speed); persisting parsed tracks (the file cache already
keeps the bytes and the parse is cheap).

## Decisions

1. **Walk the tags with `indexOf`.** One pass from `<` to `>`: `trk`/`trkseg`/`rte` open and close
   lines, `trkpt`/`rtept` add a point (lat/lon from the tag's attributes, `<ele>` from its body),
   comments and CDATA are skipped whole. Every step moves forward, so the cost is linear. No regular
   expression runs over the whole text (the Hermes trap above).
2. **Output stays GeoJSON** in togeojson's shape: one Feature per `<trk>` (LineString, or
   MultiLineString with several segments), then one per `<rte>`; lines under two points dropped; a
   point keeps `[lon, lat]` or `[lon, lat, ele]`. Callers and the map code do not change.
3. **Well-formedness, cheaply:** a segment or route must close before the next opens or its track
   ends, a point must close, and the document must reach `</gpx>`. That refuses a truncated
   download or a hand-broken file, which xmldom refused before. It is not a full XML validator: a
   file that names its tags right but nests other elements wrongly may parse; nothing of it the app
   shows would differ.
4. **Drop waypoints, names, times and extensions.** Nothing reads them (`trackLines` takes lines
   only); togeojson produced them and the old code already stripped times and extensions.

5. **Cap the profile request at 5000 points** (`capped`, evenly by index, ends kept) after
   densifying: swisstopo's limit. The heights come back for the thinned line; numbers and profile
   use it, the map keeps the full track.

## Measured after (Hermes CLI, 20 000 points, ~5 MB)

parse 60–65 ms (with or without heights), `trackMetrics` 15 ms, the map's line work
(`groundLine`, `progressNearest`, `bandLine`) 50 ms, profile stations 28 ms, the swisstopo
request's preparation 58 ms. A first draft searched `<ele>` from the point onward through the whole
text: without heights that was quadratic again (14 s); the search now stays inside the point.

## Risks / Trade-offs

- A GPX with namespace-prefixed tags (`<gpx:trkpt>`) would not parse; togeojson did not read them
  either.
- Entities in coordinates (never seen) are not decoded.
