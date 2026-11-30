# Spec Delta

## ADDED Requirements

### Requirement: Reverse the drawn line
Drawing SHALL offer "Reverse direction" on every platform: on iOS and Android as a button beside undo, redo and delete, in the route step too; on the web beside "To start". The whole line SHALL run the other way, through the same points along the same path, without routing anything anew, in one undoable step. The start SHALL become the end and the end the start; the goal SHALL stay where it is. It SHALL be disabled before the first leg and while a leg is routed, and not offered when the way down ends in a flight (as "To start") nor, in the route step, for a round trip back the same way.

#### Scenario: A descent drawn the wrong way
- **WHEN** the user loads a GPX track recorded from the summit down to the valley, opens "Edit on map" and taps "Reverse direction"
- **THEN** the line runs from the valley up to the summit along the same path, its climb is the former descent, its distance is unchanged, and the profile rises toward the summit

#### Scenario: Start and end after Done
- **WHEN** the user reverses a line drawn from A over the summit to B and taps Done
- **THEN** the tour's start is B and its end is A, each with its name and height, and the goal is unchanged

#### Scenario: A loop the other way round
- **WHEN** the user reverses a closed loop
- **THEN** the loop runs the other way round from the same start, the points and path unchanged

#### Scenario: A planned route the other way

- **WHEN** on iOS the user plans valley A → summit → village C in the route step and taps "Reverse direction"
- **THEN** C is the start and A the end, each with its name and height, the line keeps its path, and undo brings the first way back

#### Scenario: A round trip

- **WHEN** the route step holds a round trip back the same way («Rundtour»)
- **THEN** it offers no "Reverse direction"

#### Scenario: Hike and fly
- **WHEN** the tour's way down is paragliding to a landing
- **THEN** the panel offers no "Reverse direction", as it offers no "To start"

#### Scenario: Nothing to reverse yet
- **WHEN** fewer than two points are set, or a leg is still being routed
- **THEN** "Reverse direction" is disabled

## MODIFIED Requirements

### Requirement: Undo, redo and delete in every drawing step
On iOS and Android, the route step and drawing SHALL show undo, redo and delete as three buttons side by side in the sheet, in reach at the sheet's lowest height on a 6.1-inch phone, as the swisstopo app does; the bar's "Back" SHALL keep leaving the step. Undo and redo SHALL step through every change to the line's points: set by a tap or a search, moved, pulled out of a leg, removed, the whole line reversed, and (in the route step) the round trip switched on or off; a point brought back SHALL keep its name and height, and a new change SHALL clear redo. Delete SHALL remove the selected point, its neighbours joined along the ways; in the route step a removed start or end is set anew by the next map tap. Delete SHALL be disabled without a selection, for a leg's dot and for the goal. All three SHALL be disabled while a change is still being routed.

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

### Requirement: Undo on the web

On the web, drawing SHALL offer undo and redo at the top of its panel, as the app's sheet does,
through every set, move, split, loop, way back and reversal, disabled while a leg is still being
routed; a drawn point SHALL go only by undo. The route step SHALL offer undo and redo in the same
place, through every point set by a tap or a search, moved, pulled out of a leg or removed, and the
round trip switched on or off, a point brought back keeping its name and height; disabled while a
leg is still being routed. In the route step a point between SHALL still go with a tap, a start or
end with the remove button shown beside the next step while it is the point at hand, together with
the points between that led from it.

#### Scenario: Undo a loop

- **WHEN** on the web the user closes a loop and taps undo
- **THEN** the leg back to the start goes, and redo brings it back

#### Scenario: Remove the start in the route step

- **WHEN** on the web the user selects the start and taps its remove button
- **THEN** the start goes, together with the points between pulled out on the way up
