# Spec Delta

## ADDED Requirements

### Requirement: The web drags any point at once
On the web, a press on any point or leg's dot SHALL drag it at once, selected or not, the map held still, with the mouse and on touch; let go, it lands as a drag does on iOS and Android.

#### Scenario: Drag without selecting
- **WHEN** on the web the user presses a point and moves the pointer
- **THEN** the point follows at once, the map stays still, and on the drop its legs follow the ways

### Requirement: Clear the drawing
Drawing SHALL offer "Clear the drawing" on every platform while the line has a point: every point goes in one step, which undo takes back.

#### Scenario: Clear and undo
- **WHEN** on the web the user taps "Clear the drawing" and then undo
- **THEN** the line is gone, and undo brings it back with all its points

## MODIFIED Requirements

### Requirement: Moving points, loops and undo

A point SHALL be draggable with a finger or the mouse, showing straight legs while held and
following the network again when let go: on iOS and Android once selected by a tap, on the web from
a press on it. Undo and redo SHALL step through every change to the line's points, as "Undo, redo
and delete in every drawing step" lists them.

#### Scenario: Drag a point

- **WHEN** the user drags a point (on iOS and Android, a selected one) and lets go
- **THEN** both its legs SHALL follow the network to its new place, and undo SHALL put it back

### Requirement: The route step's line can be shaped
In the route step, the user SHALL be able to move start, goal, end or a point between (each is named and measured anew), and the dot halfway along a leg to send the route through another point, with a drag that starts as soon as the finger moves on it, with no hold first and without panning the map. On every platform a tap selects the point or dot, and the next map tap moves it there; on iOS and Android only a selected one drags, on the web a press on any of them drags it. Points pulled out SHALL stay with the route when the user comes back to it from the form, and a saved route SHALL open in the step with its shape (its track cut at its points) until a point moves.

#### Scenario: The line follows the finger
- **WHEN** the user drags a point (or a leg's dot) across the map, on iOS and Android a selected one
- **THEN** the point follows the finger from its first movement, the line runs straight through the finger the whole way, the map stays still, and on the drop it is routed along the ways

#### Scenario: Send the route over another path
- **WHEN** the route from start to goal follows one valley and the user drags the leg's middle dot onto a path in the next one
- **THEN** the route goes through that point along the ways, and climb, distance and time update

### Requirement: A line has one start, one goal and one end
A tour's route and its track SHALL have exactly one start, one goal and one end: the start where the line begins, the end where it ends (none when it ends at the goal). Finishing a drawing or importing a GPX file SHALL set the tour's start and end to the line's ends, each named and measured anew when it moved. While a line is drawn, the map SHALL show its start and end where Done will set them, from the first change on, on every platform: on the web an open tour's show as drafts beside its saved points, as a picked point does, and cancelling the drawing puts back what showed before (owner, 2026-11-30).

#### Scenario: Drawing on past the end
- **WHEN** the user plans start, goal and end, then draws three more points beyond the end and saves
- **THEN** the tour's end is the last drawn point, named after its place, and the map shows one end flag where the track ends

#### Scenario: The end follows while drawing
- **WHEN** the user edits a saved tour's track and draws a point past its end
- **THEN** the end shows at the new point at once, before Done, and stays there after Done

#### Scenario: Cancel the drawing
- **WHEN** the user moves the line's first point while editing a saved tour's track and then cancels
- **THEN** the start shows where it was before the drawing

### Requirement: A drawn point goes with a tap
On every platform, while drawing and in the route step, a tap on a point or a leg's dot SHALL select it, however long the finger rested; a tap on the selected one SHALL release it (in the route step a start, goal or end stays the active point, which map taps set). A tap never removes a point and never closes a loop. While one is selected, the next map tap SHALL move the point there (a leg's dot: send the leg through there) and release it; without a selection a map tap sets a point as before. The selected point SHALL be marked clearly on the map, and the panel's hint SHALL say what to do next.

#### Scenario: Select a point by tapping it
- **WHEN** the user taps a point of the drawn line
- **THEN** the point is marked as selected, the line is unchanged, and no new point is set

#### Scenario: A slow tap
- **WHEN** the user rests a finger on a point for a second and lifts it without moving
- **THEN** the point is selected, as with a quick tap

#### Scenario: Move by tapping the map
- **WHEN** a point between start and goal is selected and the user taps elsewhere on the map
- **THEN** the point moves there, its legs follow the ways, and it is no longer selected

#### Scenario: A point between on the web
- **WHEN** on the web the route runs through a point pulled out of a leg and the user taps it
- **THEN** the point is selected and stays; the bin takes it out, and undo brings it back

### Requirement: Undo, redo and delete in every drawing step
On every platform, the route step and drawing SHALL show undo, redo and delete side by side at the top of the sheet or panel, in reach at its lowest height on a 6.1-inch phone, as the swisstopo app does. The bar's "Back" SHALL keep leaving the step. Undo and redo SHALL step through every change to the line's points: set by a tap or a search, moved, pulled out of a leg, removed, the whole line reversed, cleared, and (in the route step) the round trip switched on or off; a point brought back SHALL keep its name and height, and a new change SHALL clear redo. Delete SHALL remove the selected point, its neighbours joined along the ways; in the route step a removed start or end is set anew by the next map tap. Delete SHALL be disabled without a selection, for a leg's dot and for the goal. All three SHALL be disabled while a change is still being routed.

#### Scenario: Delete a selected point
- **WHEN** the user taps a point between start and goal and then the delete button
- **THEN** the point goes, the line joins its neighbours, and the numbers update

#### Scenario: Undo a deletion
- **WHEN** the user deletes a selected point and taps undo
- **THEN** the point is back where it was and the line runs through it again; redo removes it again

#### Scenario: Undo a moved goal in the route step
- **WHEN** the user moves the goal to another summit and then taps undo
- **THEN** the goal is back on the first summit with its name and height

#### Scenario: Nothing selected
- **WHEN** no point is selected
- **THEN** the delete button is disabled

#### Scenario: Undo a reversal
- **WHEN** the user reverses the drawn line and taps undo
- **THEN** the line runs its first way again, with the same points and path; redo reverses it again

#### Scenario: Remove the start in the route step on the web
- **WHEN** on the web the user selects the start, taps its remove button, then undo
- **THEN** the start goes together with the points between pulled out on the way up, and undo brings both back

## REMOVED Requirements

### Requirement: The web shapes a line with the PWA's gestures
**Reason**: The owner wants the web to shape a line as iOS and Android do (2026-11-30): a tap selects, it never removes a point or closes a loop.
**Migration**: "A drawn point goes with a tap" covers the web; the drag at once stays in "The web drags any point at once".

### Requirement: Undo on the web
**Reason**: Folded into "Undo, redo and delete in every drawing step", which now covers the web with delete and the route step.
**Migration**: None for users: undo and redo stay where they were in the drawing, and the route step gains them.
