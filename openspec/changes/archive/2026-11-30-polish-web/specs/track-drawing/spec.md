## MODIFIED Requirements

### Requirement: Undo on the web

On the web, drawing SHALL offer undo and redo at the top of its panel, as the app's sheet does,
through every set, move, split, loop and way back, disabled while a leg is still being routed; a
drawn point SHALL go only by undo. The route step SHALL offer undo and redo in the same place,
through every point set by a tap or a search, moved, pulled out of a leg or removed, and the round
trip switched on or off, a point brought back keeping its name and height; disabled while a leg is
still being routed. In the route step a point between SHALL still go with a tap, a start or end
with the remove button shown beside the next step while it is the point at hand, together with the
points between that led from it.

#### Scenario: Undo a loop

- **WHEN** on the web the user closes a loop and taps undo
- **THEN** the leg back to the start goes, and redo brings it back

#### Scenario: Remove the start in the route step

- **WHEN** on the web the user selects the start and taps its remove button
- **THEN** the start goes, together with the points between pulled out on the way up

#### Scenario: Undo a moved goal in the web route step

- **WHEN** on the web the user drags the goal to another summit and taps undo
- **THEN** the goal is back on the first summit with its name and height, and redo moves it again
