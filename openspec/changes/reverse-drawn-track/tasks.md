# Tasks

## 1. Domain

- [ ] 1.1 `reversed(track)` in `features/map/domain/drawn-track.ts` (points, legs and each leg turned around, `goal` mapped to `points.length - 1 - goal`); verify `test/features/map/domain/drawn-track.test.ts` covers: an open line, a loop, a track with its goal in the middle, the goal at either end, a single leg, and `reversed(reversed(t))` equal to `t`

## 2. iOS and Android

- [ ] 2.1 `reverse()` in `use-track-drawing.ts`, committing `reversed(...)` through the history and ignored while busy or without a leg; verify `use-track-drawing.test.ts`: reverse then undo restores the track, redo reverses again, a reverse while a leg routes does nothing, a new change after undo clears redo
- [ ] 2.2 "Reverse direction" row in `draw-sheet.tsx` beside "To start" (icon `swap_vert`, hint "The same line, the other way"), hidden when the way down is flown, disabled while busy; strings `map.draw.reverse` / `reverseHint` in `en.json` and `de-CH.json` ("Richtung umkehren" / "Dieselbe Linie, andersherum"); verify a draw-sheet test: the row reverses the line (climb and descent swap in the summary), and it is absent for a hike-and-fly tour

## 3. Web and desktop

- [ ] 3.1 The button beside "To start" in `track-draw-panel.web.tsx`, wired through `track-drawer.web.tsx` to the same domain function and the web drawing's undo history, strings in `src/locales/web/*.json`; verify a `*.test.web.tsx`: reversing swaps the ends, undo brings the first way back, disabled while a leg routes

## 4. Integration

- [ ] 4.1 `npm run check` passes; owner checks in the Simulator (JS only, no rebuild): draw A → summit → B, "Richtung umkehren", Done → the form shows start B and end A; "Edit on map" on a tour with an uploaded descent track → reverse → the profile climbs; and once on desktop Chrome

## Workflow follow-up

- Owner approves this proposal before implementation; implementation lands in its own pull request (`feat/<issue>-reverse-track`).
- Archive the change after merge.
