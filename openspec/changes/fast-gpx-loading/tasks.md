# Tasks

## 1. Parser

- [x] 1.1 `parseGpxText` in `features/tours/data/services/gpx-parser.ts` as a linear tag walk
  (design D1–D4); verify `gpx-parser.test.ts`: a recording's points and heights in two segments, a
  point without a height, routes after tracks, a single-point segment dropped, self-closing points,
  single-quoted attributes, comments and CDATA skipped, a cut-off file and a segment left open
  refused, a waypoints-only file refused as without track data
- [x] 1.2 A size check: a ~5 MB recording parses in linear time (a test that a twice as large file
  does not take four times as long would be flaky; instead verify on the Hermes CLI and record the
  numbers in the PR)
- [x] 1.3 Remove `@xmldom/xmldom` and `@tmcw/togeojson` from `package.json` and the lock file

- [x] 1.4 `capped` in `swisstopo-profile-service.ts`: a profile request carries at most 5000 points;
  verify `swisstopo-profile-service.test.ts`: thinning keeps both ends, a 9000-point line asks for
  5000

## 2. Integration

- [x] 2.1 `npm run check` passes
- [ ] 2.2 Review in the Simulator: a ~5 MB recording on a tour, opened from the map after a fresh
  launch: the track and numbers show within about a second, the sheet and tabs respond throughout
