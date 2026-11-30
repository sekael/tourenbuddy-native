# Design

## Decisions

1. **Same rules, polish-web's layout.** Both panels' heads hold undo · redo · reverse · delete at
   the top right, where `polish-web` put undo and redo (the app's sheet top): close, the title or
   the days, then the four, which leaves the title about 90 px on a 360 px phone (it ellipsizes,
   the days scroll). "Clear the drawing" sits in the drawing's bottom row beside "To start", in the
   danger tone, as the app's sheet lists the two together. "Follow the trails" sits beside the
   drawing's status line, which says what the line follows; the route step keeps its switch in
   its options. The route step keeps polish-web's remove button beside the next step for the start
   or end at hand, as the app keeps its rows' remove action beside the bin.
2. **Shared pieces.** `EditActions` (web) renders the four buttons for both panels;
   `FollowSwitch` is the route planner's switch, moved out so the drawing has the same one.
3. **History in the route planner** stays polish-web's `useHistory` (the hook the app's route step
   uses), its snapshot widened by `turned` (the legs as they ran before a reversal, turned around),
   as the native `plan-sheet` does: the web's legs are
   cached by both ends, so a loop with its end at its start would otherwise read a leg the wrong
   way after a reversal or an undo. A drag is one step, recorded when the pointer first moves. A
   point brought back while it was still being named is named again.
4. **Tap to move** lands the point as a drag does (`land`: on the way of the leg before it); the
   legs wait (`dragging`) until it has. A pulled leg's new point is selected after, as on iOS.
5. **Straight lines while drawing:** `straight()` in the leg router returns the straight leg before
   any way is looked up, so add, move, pull and delete all follow the switch with no code of their
   own.
6. **Reverse in the route planner** is hidden for a kept uploaded track (`fixed`: the line is the
   file's, not the planner's; "Edit on map" reverses it) and for a flown way down.

## Risks / Trade-offs

- [A tap on the start no longer closes a loop on the web] → same as iOS; "To start" makes the
  way back, and the last point can be moved onto the start.
- [Selection by index] → cleared on every undo, redo, reverse, delete and drag, as on iOS.
