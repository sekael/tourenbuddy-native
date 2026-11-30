# Tasks

## 1. Domain

- [x] 1.1 `reversed(track)` in `features/map/domain/drawn-track.ts` (points, legs and each leg turned around, `goal` mapped to `points.length - 1 - goal`); verify `test/features/map/domain/drawn-track.test.ts` covers: an open line, a loop, a track with its goal in the middle, the goal at either end, a single leg, and `reversed(reversed(t))` equal to `t`

## 2. iOS and Android

- [x] 2.1 `reverse()` in `use-track-drawing.ts`, committing `reversed(...)` through the history and ignored while busy or without a leg; verify `use-track-drawing.test.ts`: reverse then undo restores the track, redo reverses again, a reverse while a leg routes does nothing, a new change after undo clears redo
- [x] 2.2 "Reverse direction" row in `draw-sheet.tsx` beside "To start" (icon `swap_vert`, hint "The same line, the other way"), hidden when the way down is flown, disabled while busy; strings `map.draw.reverse` / `reverseHint` in `en.json` and `de-CH.json` ("Richtung umkehren" / "Dieselbe Linie, andersherum"); verify a draw-sheet test: the row reverses the line (climb and descent swap in the summary), and it is absent for a hike-and-fly tour

## 3. Web and desktop

- [x] 3.1 The button beside undo and redo in `track-draw-panel.web.tsx`, wired through `track-drawer.web.tsx` to the same domain function and the web drawing's undo history, strings in `src/locales/web/*.json`; verify a `*.test.web.tsx`: reversing swaps the ends, undo brings the first way back, disabled while a leg routes

## 4. Found in review

- [x] 4.0a `trackMetrics` counts each line from its lower end (a loop both ways, halved), so a reversed line swaps climb and descent exactly; verify `route-metrics.test.ts`: the swap, a loop, flat noise from either end stays 0 m
- [x] 4.0b "Edit on map" on a saved track: the form loads it first (`savedLine()`), `seedTrack()` seeds from the GPX cache unless the track was removed; the "heights loading" hint only while heights are unknown; verify `draw-sheet.test.tsx`: the saved line's points, a removed track starts from the stops, a line only down shows its numbers without the hint

## 4b. Owner review (2026-11-30)

- [x] 4.1 "Reverse direction" as a button in `EditActions` (undo · redo · reverse · delete), the draw sheet's row gone, `map.draw.reverseHint` removed; verify `draw-sheet.test.tsx` presses the button
- [x] 4.2 The route step (`plan-sheet.tsx`): `reverse()` swaps start and end, turns the points between and the legs around (`turned`, part of the undo snapshot); hidden for a round trip and a flown way down; verify `plan-sheet.test.tsx`: the route runs the other way along the same legs, undo restores it, no button for a round trip
- [x] 4.3 "Skip" only while there is a step after the start to go on to (iOS, Android, web); verify `plan-sheet.test.tsx`: no Skip with goal and end set, Skip moves on from an empty start

## 5. Integration

- [ ] 5.1 `npm run check` passes; owner checks in the Simulator (JS only, no rebuild): plan A → summit → B in the route step, the ⇅ button beside undo, Done → the form shows start B and end A; the same in "Edit on map"; "Edit on map" on a tour with an uploaded descent track → reverse → the profile climbs; and once on desktop Chrome

## Workflow follow-up

- Owner approves this proposal before implementation; implementation lands in its own pull request (`feat/<issue>-reverse-track`).
- Archive the change after merge.
