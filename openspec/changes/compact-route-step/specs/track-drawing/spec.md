# Spec Delta

## ADDED Requirements

### Requirement: Drawing shares the route step's sheet
On iOS and Android, drawing a track SHALL use the route step's sheet: it SHALL open at the small height with one card holding the line's numbers (distance, climb, descent, time), what the next tap does, and undo, redo, reverse and delete; the elevation profile, back to the start, clear and "Save GPX track" SHALL be one drag up (owner, 2026-12-03). Drawing SHALL offer the route step's search; choosing a result SHALL fly the map to the place as in the route step, without setting a point.

#### Scenario: Editing a saved track opens small
- **WHEN** the user taps "Edit on map" in a tour's form
- **THEN** the drawing's sheet opens at its small height with the numbers and the edit buttons, and the rest of the screen is map

#### Scenario: Search while drawing
- **WHEN** the user draws, searches "Kleine Scheidegg" and chooses it
- **THEN** the map flies there, centred above the sheet, and the line is unchanged until the next tap

#### Scenario: Profile one drag up
- **WHEN** the user drags the drawing's sheet up to its medium height
- **THEN** the elevation profile, back to the start, clear and "Save GPX track" show
