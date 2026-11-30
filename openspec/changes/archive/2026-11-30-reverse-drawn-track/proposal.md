# Proposal

## Why

A track often exists only the wrong way round: a friend's recording of the descent, a GPX download
written summit-to-valley, or a line drawn from the far end. Today the only fix is to draw it again
point by point. Users need to turn a drawn or loaded track around in one tap.

## What Changes

- The track drawing gains "Reverse direction" on iOS, Android, web and desktop: on iOS and Android
  a button beside undo, redo and delete, in the route step too; on the web beside "To start". It
  turns the whole line around: the same points and the same path, run the other way, in
  one step that undo takes back. Nothing is routed anew.
- The line's ends trade roles: its start becomes its end and its end its start; the goal stays where
  it is. Climb and descent trade places, the distance stays, the time and the profile follow the new
  direction. On Done the tour's start and end are set from the new ends, as after any drawing.
- It works on a track loaded for editing ("Edit on map" on an uploaded, recorded or saved track) as
  on a fresh drawing; a closed loop runs the other way round.
- Undo and redo step through a reversal like any other change, on every platform.
- The route step (start, goal, end planning) on iOS and Android gets the same button (owner,
  2026-11-30, widening the first assumption): most routes are planned there, not drawn. Not for a
  round trip there and back the same way, which reads the same reversed.
- Found with it: the route step's "Skip" showed with nothing left to skip to (goal and end set) and
  did nothing; it shows only while there is a step to go on to (iOS, Android and web).

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `track-drawing`: a new requirement for reversing the line; the undo lists ("Undo, redo and delete
  in every drawing step" on iOS and Android, "Undo on the web") name the reversal among the changes
  they step through.

## Impact

- Domain: a pure `reversed(track)` next to `withWayBack` in `features/map/domain/drawn-track.ts`
  (points, legs and the goal's index turned around).
- Native: `use-track-drawing.ts` (`reverse()` committing through the undo history), `edit-actions.tsx`
  (the button), `draw-sheet.tsx` and `plan-sheet.tsx`.
- Web: `track-drawer.web.tsx` / `track-draw-panel.web.tsx` (the button beside "To start"), using the
  same domain function.
- i18n: `map.draw.reverse` in `en.json` / `de-CH.json`, the web namespace's own.
- No backend, native-config or dependency change (JS only: no rebuild needed).
