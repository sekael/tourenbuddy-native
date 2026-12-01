# Proposal

## Why

Opening a tour whose GPX file came from elsewhere (a watch or app recording, ~5 MB) shows
"Loading the track…" for well over 20 seconds on an iPhone 15. During that time the app does not
respond: the tour sheet, the other tabs' controls and the map's taps wait until the track is in
(owner's recording, 2026-12-01). It happens on each first view of the track after a launch, because
the parsed track lives only in memory.

The cause is the parse, not the download or the profile: before parsing, the client strips each
point's `<extensions>` with a lazy regular expression, and on Hermes that expression runs in
quadratic time (measured on Hermes: 0.9 MB → 9 s, 1.8 MB → 36 s; a ~5 MB file needs minutes on a
desktop CPU). The XML parse that follows builds a full document of every point on the JS thread.

## What Changes

- A GPX file is read by one linear scan over its text that picks out what the app uses: each
  track segment's and route's points with their longitude, latitude and height. No document is
  built and no regular expression runs over the whole file. A ~5 MB recording parses in tens of
  milliseconds, so selecting a tour draws its track at once and the app stays responsive.
- What a track reads as is unchanged: the same lines, points and heights, the same refusal of a
  broken or empty file ("not a valid GPX"), the same 5 MB limit. Waypoints, names, times and
  device extensions were never shown and are no longer read.
- A track without heights asks swisstopo for the terrain's with at most 5000 points (the service's
  limit; it refused a long recording outright with HTTP 413, so such a track never got its numbers
  or profile). The map still draws every point.
- `@xmldom/xmldom` and `@tmcw/togeojson` are removed (nothing else uses them).
- Precomputing every track at sign-in is not needed and not done: with the parse this fast, a
  track still loads on demand.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `gpx-tracks`: a requirement that loading a large track keeps the app responsive and the track
  appears promptly.

## Impact

- Data: `features/tours/data/services/gpx-parser.ts` (the scan replaces xmldom + togeojson),
  `swisstopo-profile-service.ts` (`capped`);
  its callers (`gpx-track-service.ts`, the native and web forms' import) keep the same API.
- `package.json` / `package-lock.json`: two dependencies fewer.
- Web benefits the same way (it shares the parser).
- No backend, native-config or native-dependency change: JS only, no rebuild needed.
