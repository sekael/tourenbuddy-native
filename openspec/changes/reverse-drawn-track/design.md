# Design

## Context

- A drawing is a `DrawnTrack` (`features/map/domain/drawn-track.ts`): `points`, `legs[i]` from
  `points[i]` to `points[i + 1]`, and an optional `goal` index (the route's goal; the first point is
  the start, the last the end unless the goal is that point). `withWayBack` already builds the exact
  way back from it; "To start" commits it through the drawing's undo history.
- Native: `use-track-drawing.ts` owns the track, `past` / `future` (undo/redo) and the busy state;
  `draw-sheet.tsx` shows "To start" (hidden for a closed line and when `landsByAir(draft)`) and
  "Clear". Web: `track-drawer.web.tsx` and `track-draw-panel.web.tsx` share the domain and show "To
  start" beside undo, redo and Done.
- Done turns the drawing into GPX and sets the tour's start and end from the line's ends (spec "A
  line has one start, one goal and one end"), which already covers the swapped ends.

## Goals / Non-Goals

**Goals:**
- One pure function both platforms call; the reversal is a normal commit (undo, redo, numbers and
  profile follow from the new track as after any change).

**Non-Goals:**
- Routing the reversed legs again (a way's network is the same both ways; re-routing could change a
  path the user shaped by hand or a recorded track's line).
- The route step (plan sheet), see proposal.

## Decisions

1. **`reversed(track)` in the domain**, beside `withWayBack`: points reversed, legs reversed in order
   and each leg's coordinates reversed, `goal` mapped to `points.length - 1 - goal` when set. Pure,
   and its own inverse (`reversed(reversed(t))` equals `t`), which the tests pin.
2. **Committed like "To start"** (`commit(reversed(trackRef.current))`), so the history, the busy guard
   and the profile refresh need nothing new. The profile is fetched for the new track as after any
   commit; the heights could be reversed locally instead, but one more profile request per tap
   isn't worth a second code path.
3. **Shown where "To start" is, with the same guard plus legs present**: hidden when the way down is
   flown (`landsByAir`), disabled while `busy` or without a leg. A closed loop can be reversed (only
   "To start" is hidden for it).
4. **Icon `swap_vert`** (already in the registry): "the same line, the other way", distinct from
   "To start"'s `u_turn_left`.

5. **Climb and descent swap exactly (spec "A descent drawn the wrong way").** swisstopo answers the
   same heights either way round, but `trackMetrics`' 5 m hysteresis remembers where a swing
   began, so a reversed line counted a few metres differently (363/337 → 340/365, review round 1).
   It now counts each line from its lower end (a loop, both ends as high: both ways, halved), so
   the same line reversed swaps its numbers exactly, in the panel, on the saved tour and on the
   web. Flat recorder noise still counts 0 m from either end. Existing tours may move a metre or
   two.
6. **"Edit on map" opens a saved track as saved** (needed for the descent scenario on a saved tour;
   a gap from before this change): the native form loads the saved GPX first (`savedLine()`, as the
   web form does), and the drawing seeds from it through the shared GPX cache. Offline and never
   cached, it starts from the route's stops, as the web. The drawing's "heights loading" hint now
   waits for unknown heights, not for a climb of 0 m (a line only down showed it forever).

## Risks / Trade-offs

- [A loaded track keeps at most 10 of its turning points as draggable points (`trackFromLine`)] →
  reversal keeps exactly those points and the whole line between them, so nothing is lost.
- [A reversed drawing whose goal was its last point now begins at the goal] → `routeStops` already
  reads that as no separate start; Done sets the tour's start at the goal and its end at the former
  start, which is what "the other way" means for a one-way line. The same the other way round: a
  drawing begun at the goal (a tour with only a goal) has no start; reversed, it has a start and
  ends at the goal, the form's end "not set" (owner, 2026-11-30: as specified).
