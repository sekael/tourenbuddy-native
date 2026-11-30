# Spec Delta

## ADDED Requirements

### Requirement: Start, goal and end move in the route step only
On every platform the form SHALL show start, goal and end and offer "Change route on the map", the
route step; it SHALL offer no other way to set, move or remove them, so they stay on the tour's
track. Their names and heights SHALL stay editable in the form. A saved or uploaded track SHALL open
in the route step as a line to edit: its points on the line, a moved one rerouting only the legs it
touches.

#### Scenario: Editing the start of a tour with a track
- **WHEN** the user edits a tour with a GPX track and taps "Change route on the map"
- **THEN** the route step shows the track with its start, goal and end on it, and moving the start reroutes only its leg; Done shows the new start in the form, named and measured

#### Scenario: No controls of its own
- **WHEN** the form shows a tour with a start and no end
- **THEN** it offers no pick, remove, suggestion, "Set by hand" or "Round trip" for them

#### Scenario: A GPX file's ends
- **WHEN** the user picks a GPX file whose line starts in another valley than the tour's start
- **THEN** the start moves to the line's first point, named and measured anew

### Requirement: The route step suspends the form
While the route step is open from a tour's form (create, edit or suggest), the form SHALL collapse
to its header with its inputs disabled and no way to dismiss or submit it, and SHALL keep every
value entered; Done applies what the step changed, cancel nothing.

#### Scenario: Notes kept
- **WHEN** the user edits a tour's notes, opens the route step and cancels it
- **THEN** the form shows the edited notes and the points as they were

## MODIFIED Requirements

### Requirement: Location pick preserves unsaved form edits

Opening, finishing or cancelling the route step from the tour create, edit or suggest form SHALL
NOT discard any value the user has entered but not yet saved. After it, every field SHALL show the
value it had before, except the points and track the step changed. This SHALL hold on every
platform and viewport.

#### Scenario: Route step during creation keeps partners and activity type

- **WHEN** the user creates a tour on a mobile viewport, selects partners and an activity type, then moves the start in the route step and taps Done
- **THEN** the form SHALL show the selected partners and activity type unchanged
- **AND** the start point SHALL be where the route step left it

#### Scenario: Route step during tour edit keeps edits

- **WHEN** the user edits an existing tour on a mobile viewport, changes the notes, then sets an end point in the route step
- **THEN** the changed notes SHALL still be in the form

## REMOVED Requirements

### Requirement: Round Trip Tour shortcut
**Reason**: It set the end and the track outside the route step; the route step's "Round trip" does the same with the points on the track.
**Migration**: "Change route on the map", then "Round trip" at the end.

### Requirement: Start and end suggestions
**Reason**: A suggestion set a point off the track.
**Migration**: The route step's search finds stops and places by name.

### Requirement: GPX fills empty points
**Reason**: A file now sets start and end to its ends ("A line has one start, one goal and one end", track-drawing), so they are on its line.
**Migration**: None.

### Requirement: Start and end fold away until set
**Reason**: Without controls of their own, start and end are two read-only rows.
**Migration**: None.

### Requirement: Points from the track follow it
**Reason**: Every start and end now comes from the route step or the track, so all of them follow it.
**Migration**: None.

### Requirement: Start and end points in any order
**Reason**: The form no longer sets points; the route step sets either first or alone ("Route step on the live map", tour-creation-flow).
**Migration**: None.
