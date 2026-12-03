# Proposal

## Why

Setting a tour's points needs the map, yet on iOS the route step's sheet opens at half the screen
(issue #68): bar, search, a card of four edit buttons and three tall rows for start, goal and end,
the last one cut off. The mobile web app's planner leaves most of the screen to the map: start ·
goal · end side by side, the options folded away.

Choosing a search result does not reliably show the place either: the map moves only when the
place is out of view (a village picked with all of Switzerland in view stays a dot), and with
other points set it frames the whole route instead. The issue asks that the map zoom in, centred
on the place, whenever one is searched.

## What Changes

- The route step's sheet opens small, about a third of the screen. It shows what setting the
  points needs: Cancel, the title and Continue; the search; one card with start · goal · end side
  by side (the one the next tap sets marked, each set one with its name, the others "Required" or
  "Optional"), the next step in a line, and undo, redo, reverse and delete. Tapping a point in the
  card makes it the one the next tap sets, as the rows did.
- One drag up (the sheet's second height, a little over half) shows the rest as today: the
  route's numbers, round trip, skip, the next day, "Save GPX track" and the hints on selecting
  and removing points.
- While a search is typed, its results take the card's place, so they have the room the keyboard
  leaves; choosing a result or clearing the search brings the card back.
- Choosing a search result sets the point and flies the map to the place, centred in the map
  above the sheet, at the place's own zoom (a village closer than a region, a stop or an address
  closer still), whether it was in view or not. The map stays there while the route's line forms;
  the next tap on the map frames the route again, as now.
- The camera frames above the sheet at the height it stands at (small or medium), not always
  above half the screen.
- Track drawing ("Edit on map", "Draw on map") gets the same sheet (owner, 2026-12-03: one
  design for picking points and editing tracks, creating or editing a tour). It keeps its own
  behaviour, each tap extending the line, but opens small with the same card: its numbers
  (distance, climb, descent, time) instead of start · goal · end, the next step, and the edit
  buttons; the elevation profile, back to the start, clear and "Save GPX track" one drag up. It
  gains the search: choosing a place flies the map there as in the route step, without setting a
  point (the next tap draws there).
- The goal's icon becomes a mountain peak everywhere (route step, drawing handles on the map,
  form, tour details; the web's planner, form and details too): next to the end's chequered flag,
  the goal's flag read the same, worst on the map (owner, 2026-12-03). Start (ring) and end
  (chequered flag) keep theirs.
- Scope: iOS and Android, except the goal's icon, which changes on the web too. The web's
  planner layout is unchanged.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `tour-creation-flow`: the route step's sheet opens small with a compact summary (new requirement,
  the "Fold for more map" scenario reworded); a searched place centres the map.
- `track-drawing`: drawing shares the route step's sheet, search included.
- `tour-info-extended`: the goal's icon is a peak, not a flag.

## Impact

- Presentation: the route step (`tours/presentation/plan-sheet.tsx`), the drawing
  (`draw-sheet.tsx`), what they share (`step-sheet.tsx`: the card, the search results, the sheet's
  height) and the start · goal · end strip (`route-stops.tsx`); the step sheet's heights
  (`core/adaptive/sheet.tsx`); the map's framing above the sheet and after a search
  (`map/presentation/map-screen.tsx`, `stores/map-store.ts`).
- Tests: `plan-sheet.test.tsx` updated for the card, new tests for the strip, the search's camera
  and the drawing's search.
- No new strings expected (the cards reuse the rows' and hints' texts), no dependency, no native
  change (no rebuild), no backend, no `docs/publishing.md` change.
