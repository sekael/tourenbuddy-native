## ADDED Requirements

### Requirement: The map's controls on the web

On the web the map SHALL show the app's row of controls at its bottom, clear of the navigation bar
or rail and of the attribution, none overlapping at 360 px in German: a search button, the "Meine
Touren | Tour hinzufügen" capsule, and a map button, as translucent frosted glass in the app's blue.
The compass SHALL show while the map is rotated. Search SHALL find places, huts and stops; picking
a result SHALL close the search and fly the map to it without placing a marker. The map button
SHALL open the map sheet: the base maps and the overlays as previews, the current ones marked, and
rows for the legend and the offline maps; the legend and the offline maps SHALL each have a way back
to the map sheet. Keyboard users SHALL reach every control in reading order, and Escape SHALL close
the search and the sheet.

#### Scenario: Searching a hut

- **WHEN** the user taps search, types "Blüemlisalphütte" and picks the hut
- **THEN** the search closes and the map shows the hut close up, with no marker at it

#### Scenario: Switching to aerial

- **WHEN** the user opens the map sheet and picks the aerial preview
- **THEN** the map switches to aerial imagery, the preview is marked, and the overlays stay on

#### Scenario: Offline maps and back

- **WHEN** the user opens Offline maps from the map sheet and goes back
- **THEN** the map sheet shows again

#### Scenario: Narrow phone in German

- **WHEN** the map shows at 360 px in German
- **THEN** search, the capsule and the map button sit in one row without overlapping
