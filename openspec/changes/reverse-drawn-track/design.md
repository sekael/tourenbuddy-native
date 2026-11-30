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

## Risks / Trade-offs

- [A loaded track keeps at most 10 of its turning points as draggable points (`trackFromLine`)] →
  reversal keeps exactly those points and the whole line between them, so nothing is lost.
- [A reversed drawing whose goal was its last point now begins at the goal] → `routeStops` already
  reads that as no separate start; Done sets the tour's start at the goal and its end at the former
  start, which is what "the other way" means for a one-way line.
