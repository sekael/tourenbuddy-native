# Proposal

## Why

The web app is what Android users run until the Android app ships, and it shapes a track
differently from iOS: no undo, redo or delete in the route step, no delete or clear in the drawing,
no straight lines while drawing, and a tap that removes a point between or closes a loop where iOS
selects. Users switching devices meet two tools for one job. The owner (2026-11-30): "Web must have
the same track options as native, including undo/redo/delete with same behavior."

## What Changes

- **Route step (web):** "Reverse direction" and delete join undo and redo (polish-web) at the top
  of the panel, with the rules iOS and Android have: every change to the points is one undo step (set by a tap or a
  search, dragged, pulled out of a leg, moved by a tap, removed, round trip, reversed); delete
  takes out the selected point between, else the active start or end, never the goal; all wait
  while a change is still routed.
- **Drawing (web):** delete beside undo, redo and reverse at the top (the selected point, its
  neighbours joined along the ways; never a route's goal), "Clear the drawing" beside "To start",
  and the "Follow the trails" switch beside the status line (off: new legs straight).
- **Taps (web), as on iOS and Android:** a tap on a point between or a leg's dot selects it and a
  tap on the selected one lets it go; the next map tap moves it there (a dot: the leg goes through
  there); the selected one is ringed on the map and the status says what to do next. A tap never
  removes a point, and a tap on the start no longer closes a loop ("To start" and moving the last
  point stay).
- **Start and end follow the line while drawing (web), as on iOS and Android (owner, 2026-11-30):**
  an open tour's start and end show at the line's ends from the first change on, as drafts beside
  the saved ones, and Done sets them there. The web form took a saved track's ends only for points
  it had filled itself; it now takes them as the app does (`drawnEnds`), so the map doesn't jump
  back on Done. Cancel puts back what showed before.
- Kept on the web: a press on any point drags it at once (mouse and touch), as before.

## Capabilities

### Modified Capabilities
- `track-drawing`: "Undo, redo and delete in every drawing step", "A drawn point goes with a
  tap" and "The route step's line can be shaped" cover the web; "The web shapes a line with the PWA's gestures" keeps only the drag; "Undo
  on the web" goes (folded into the first).

## Impact

- Web only: `route-planner.web.tsx`, `track-drawer.web.tsx`, `track-draw-panel.web.tsx`,
  `use-track-drawing.web.ts` (`remove`, `clear`), `use-leg-router.web.ts` (`straight`),
  `track-draw-layer.web.ts` (the selection ring); new `edit-actions.web.tsx` and
  `follow-switch.web.tsx` (the switch moved out of the route planner). Builds on `polish-web`'s
  layout and its `useHistory` in the route planner.
- i18n: web `map.draw.delete` / `clear`, `map.plan.hint.select` / `selected` / `selectedLeg` /
  `remove`; `map.plan.hint.via` / `shape` and `map.draw.reverseHint` go.
- Builds on `reverse-drawn-track` (archive that first: this delta rewrites requirements it
  modifies). No backend, native or dependency change.
