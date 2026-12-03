# Tasks

## 1. Domain

- [ ] 1.1 `seasonOrder` in `calendar/domain/season-runs.ts` (D6); tests in `season-runs.test.ts`:
  each season as current, a tour on several seasons, wrap from autumn to winter, untagged last,
  ties by name
- [ ] 1.2 Tour list order (D1, D5): `sortEntries` with upcoming and name; tests for a running
  multi-day tour ahead, today ahead, yesterday past, past newest first, undated last, unnamed last,
  accents and numbers, outing rows by outing name and span

## 2. Presentation

- [ ] 2.1 `sort` and `setSort` in `useTourFiltersStore`, kept by `reset`, `clearAll`,
  `showFriendTours` (D2); remembered via `tour-sort-choice.ts` / `.web.ts` (D3); tests
- [ ] 2.2 Sort row on the native tours sheet (D4), keys in `en.json` and `de-CH.json`
- [ ] 2.4 Sort row on the web list (D4), shared `listEntries`, keys in the `web` namespace's
  `en.json` and `de-CH.json`; web test
- [ ] 2.3 Native Seasons chart and web Seasons Gantt use `seasonOrder`

## 3. Integration

- [ ] 3.1 `npm run check` passes
- [ ] 3.2 Review in the Simulator: sort row, each order, persistence across a relaunch, Seasons order
