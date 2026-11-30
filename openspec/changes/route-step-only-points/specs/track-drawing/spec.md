# Spec Delta

## MODIFIED Requirements

### Requirement: Following can be switched off
The route step's switch "GPX-Track speichern" ("Save GPX track") SHALL decide whether the tour has a track: on, the legs follow the ways (ski routes, then hiking trails, then other ways, else straight) and the line becomes the tour's GPX; off, the step draws no line, the tour keeps only its points, and Done takes any track it had away, an uploaded one too. It SHALL start on for a tour with a track and off for one without; a new tour's first plan starts on. The drawing's switch "Den Wegen folgen" SHALL turn following off, every new leg straight, and on again.

#### Scenario: No track by choice
- **WHEN** the user edits a tour with an uploaded GPX, switches "Save GPX track" off in the route step and taps Done
- **THEN** the form shows no track and the points where they were, and saving leaves the tour without a GPX

#### Scenario: A tour without a track
- **WHEN** the user opens the route step of a tour that has no track
- **THEN** "Save GPX track" is off, and Done adds no track

#### Scenario: Straight by choice while drawing
- **WHEN** the user switches "Den Wegen folgen" off while drawing
- **THEN** every new leg runs straight between its points, and switched on again the ways are followed as before

#### Scenario: Overlays at hand
- **WHEN** the user is in the route step or drawing and taps the "Skitouren" chip at the top of the map
- **THEN** the ski overlay shows on the map, the step and its points stay as they were, and another tap hides it
