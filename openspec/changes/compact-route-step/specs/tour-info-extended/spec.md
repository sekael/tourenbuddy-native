# Spec Delta

## MODIFIED Requirements

### Requirement: Point icons match the form

The start, goal and end of a tour SHALL use the same icons wherever they show — form, detail rows, the route step and drawing, and map markers: a ring for the start, a mountain peak for the goal, a chequered flag for the end. The goal and the end SHALL NOT both be flags: a flag beside a chequered flag read the same (owner, 2026-12-03). No house glyph SHALL mark a start, since a house marks a hut on swisstopo maps.

#### Scenario: Start marker on the map

- **WHEN** a tour with a start point is open
- **THEN** its start marker SHALL carry the ring glyph and its detail row the ring icon

#### Scenario: Goal and end apart on the map

- **WHEN** the user plans a route with a goal and an end
- **THEN** the goal's handle on the map SHALL carry the peak and the end's the chequered flag, as their places in the sheet do

### Requirement: Start/end point display

The tour info sheet SHALL display start and end points with route icons. When the start point is set without an end point, the sheet SHALL indicate a one-way tour to the goal rather than a round trip. When the end point is set without a start point (a stage connected to the next one), the sheet SHALL display the end row alone.

#### Scenario: Start and end points set

- **WHEN** the tour has both start and end points, more than 10 m apart
- **THEN** they SHALL be displayed as two point rows, each by its name (else its coordinates), with `trip_origin` and `sports_score` icons (see Point icons match the form)

#### Scenario: Only start point (one-way to goal)

- **WHEN** the tour has a start point but null end point
- **THEN** the start row SHALL be displayed, and the end row beside it SHALL read "One-way to goal" with the goal's peak icon — unless the way down is flown, when it SHALL read "not set yet" under the Landing label

#### Scenario: End at the start (round trip)

- **WHEN** the tour's end point is the same place as its start point (within 10 m, as on the map)
- **THEN** the start row SHALL be displayed, and the end row SHALL read "Round trip" without an elevation

#### Scenario: Only end point (connected stage)

- **WHEN** the tour has an end point but null start point
- **THEN** the end point row SHALL be displayed — its name, else its coordinates, with its elevation only alongside a name — and no start row SHALL be displayed

#### Scenario: No start/end points

- **WHEN** both start and end points are null
- **THEN** no start/end point rows SHALL be displayed
