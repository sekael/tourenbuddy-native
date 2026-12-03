# Spec Delta

## MODIFIED Requirements

### Requirement: Route step in a sheet over the live map
On iOS and Android the route step, a point pick from the form, and track drawing SHALL run on the Map tab's live map with a sheet holding the step's controls, at a small and a medium height; the map above the sheet SHALL take taps and gestures. The form SHALL close while they run, keeping its draft, and SHALL return with every field as it was plus what the step set. The sheet's title SHALL name the point or the step.

#### Scenario: Fold for more map
- **WHEN** the user drags the route step's sheet down to its small height
- **THEN** only the summary (title, buttons, search, start · goal · end, next step, edit buttons) shows and the rest of the screen is map

#### Scenario: Pick from the form keeps the draft
- **WHEN** the user has typed a name, taps Change on the end point, taps the map and taps Done
- **THEN** the form returns with the typed name and the new end

## ADDED Requirements

### Requirement: The route step opens small
The route step's sheet SHALL open at its small height and leave most of the screen to the map. That height SHALL hold what setting the points needs: Cancel, Continue, the search, start · goal · end side by side with the one the next tap sets marked, the next step, undo, redo, reverse and delete. The route's numbers and options SHALL be one drag up. While a search is typed, its results SHALL take the sheet's room.

#### Scenario: Opens small
- **WHEN** the user taps "Add tour"
- **THEN** the sheet opens at its small height, showing Cancel, Continue, the search, start · goal · end and the next step, and the rest of the screen is map

#### Scenario: Options one drag up
- **WHEN** the user drags the route step's sheet up to its medium height
- **THEN** the route's numbers, round trip, the next day and "Save GPX track" show

#### Scenario: A point in the card
- **WHEN** the user taps the end in the card and then the map
- **THEN** the end is set there, named, and the card shows its name

#### Scenario: Results take the room
- **WHEN** the user types "Mürren" in the search at the small height
- **THEN** the results show under the search field above the keyboard, and the card comes back once one is chosen

### Requirement: A searched place centres the map
Choosing a search result in the route step SHALL set the active point there and fly the map to the place, centred in the part of the map above the sheet at either height, at a zoom suited to the place (a village closer than a region, a stop or an address closer still), whether or not it was in view. The map SHALL stay there while the route's line forms; the next tap on the map SHALL frame the route again as before.

#### Scenario: Place already in view
- **WHEN** the map shows all of Switzerland and the user chooses "Mürren" for the start
- **THEN** the map zooms in, Mürren in the middle of the map above the sheet

#### Scenario: Goal far from the start
- **WHEN** the start is set in Lauterbrunnen and the user chooses "Zermatt" for the goal
- **THEN** the map flies to Zermatt, centred above the sheet, and stays there while the line forms

#### Scenario: Sheet at its medium height
- **WHEN** the sheet stands at its medium height and the user chooses a result
- **THEN** the place sits in the middle of the map above the sheet, not behind it
