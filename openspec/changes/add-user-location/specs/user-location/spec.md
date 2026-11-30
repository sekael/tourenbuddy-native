# Spec Delta

## Purpose

Shows users where they are on the map: a button that finds the device's position, shows it with its
accuracy and flies there, and clears it again, with the position never leaving the device.

## ADDED Requirements

### Requirement: My location button on the map

The map SHALL offer a "My location" button on iOS, Android, web and desktop, wherever the map's own
controls show (browsing the map, not while planning, drawing or framing an offline region). On a
phone it SHALL sit in the thumb zone with the other map controls, never covering them. Its look and
accessible name SHALL say whether the position shows.

#### Scenario: Button on the map

- **WHEN** the user opens the Map tab
- **THEN** a "My location" button shows with the map's controls, in its "off" look

#### Scenario: Button while drawing

- **WHEN** the user is drawing a track
- **THEN** the "My location" button is hidden, as the other map controls are

### Requirement: First press shows the position and flies there

Pressing the button while the position doesn't show SHALL show the user's position on the map as a
dot with its accuracy, and fly the map there, close enough to see the paths around (about zoom 14),
or keep the zoom when the map is already closer. The dot SHALL move as the device moves while it
shows; the camera SHALL NOT follow it. With reduced motion requested, the flight SHALL jump.

#### Scenario: Locate

- **GIVEN** the location permission is granted and the map shows all of Switzerland
- **WHEN** the user presses "My location"
- **THEN** the dot with its accuracy appears at the user's position, the map flies there at about zoom 14, and the button turns "on"

#### Scenario: Walking with the position shown

- **WHEN** the position shows and the user walks 100 m
- **THEN** the dot moves with them and the map stays where it is

### Requirement: Second press clears the position

Pressing the button while the position shows SHALL remove the dot from the map and stop listening to
the device's position. The map SHALL stay where it is. A press while the first fix is still pending
SHALL cancel it.

#### Scenario: Clear

- **GIVEN** the position shows
- **WHEN** the user presses "My location" again
- **THEN** the dot disappears, the map doesn't move, and the button turns "off"

#### Scenario: Cancel while locating

- **WHEN** the user presses the button twice before the first fix arrives
- **THEN** no dot appears and the map doesn't move

### Requirement: Permission asked only when the user asks

The app SHALL ask for location access only on a press of "My location" when it was never asked
before, never at launch, sign-in or onboarding, and only for while the app is in use, never in the
background.

#### Scenario: First press ever

- **WHEN** a user who never answered the prompt presses "My location"
- **THEN** the system asks for location access while using the app, and on "Allow" the position shows and the map flies there

#### Scenario: Launch

- **WHEN** the app starts or the user signs in
- **THEN** no location prompt appears

### Requirement: No position, a plain message

When the position cannot be had, the button SHALL stay "off", the map SHALL stay as it was, and a
message SHALL say why in the user's language: no access (refused, or location services turned off,
with a way to the system settings where the platform offers one), or no fix within 15 seconds.

#### Scenario: Access refused

- **GIVEN** the user refused location access
- **WHEN** they press "My location"
- **THEN** a message says TourenBuddy may not use their location and offers to open the settings, and no dot appears

#### Scenario: No fix in a valley

- **WHEN** the device finds no position within 15 seconds of the press
- **THEN** a message says the position couldn't be found, and the button is "off" again

### Requirement: The position stays on the device

The user's position SHALL be used only to draw the dot and fly the map: it SHALL NOT be stored,
synced, cached for offline use or sent to the backend. The position SHALL show again after a restart
only once the user presses the button again.

#### Scenario: Restart

- **GIVEN** the position showed when the app was closed
- **WHEN** the user opens the app again
- **THEN** the map shows no dot and the button is "off"
