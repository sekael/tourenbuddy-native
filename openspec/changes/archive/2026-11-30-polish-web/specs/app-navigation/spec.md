## MODIFIED Requirements

### Requirement: Map, Calendar, Contacts and Profile tabs

The app SHALL offer four top-level places, Map, Calendar, Contacts and Profile, and SHALL open on the
Map. On iOS and Android they SHALL sit in the system tab bar: Liquid Glass on iOS, the Material 3
navigation bar on Android. On the web they SHALL sit in a navigation bar at the bottom below 600 px
and in a navigation rail at the left from 600 px, each place with its icon and label. The selected
place SHALL be marked, also for assistive technology, and the labels SHALL follow the app language.
Contacts SHALL show the number of pending friend requests and Profile the number of inbox entries
that need attention, "9+" beyond nine, nothing at zero.

#### Scenario: App opens on the map

- **WHEN** the user opens the app
- **THEN** the Map tab is shown and marked as selected

#### Scenario: Switching to the calendar

- **WHEN** the user selects Calendar
- **THEN** the calendar is shown and Calendar is marked as selected, Map no longer

#### Scenario: Opening on the calendar from a link

- **WHEN** the app is opened at the calendar's address
- **THEN** the calendar is shown and Calendar, not Map, is marked as selected

#### Scenario: Selecting the current place again

- **WHEN** the user selects the place that is already shown
- **THEN** it stays shown and selected

#### Scenario: Contacts and profile are places

- **WHEN** the user selects Profile
- **THEN** the profile is shown as a place, with the tab bar (web: the navigation bar or rail) still
  visible, not as a sheet

#### Scenario: Desktop window

- **WHEN** the web app runs in a window 600 px or wider
- **THEN** the places sit in a rail at the left; Contacts and Profile open in a panel beside the
  map, which stays visible

#### Scenario: Map stays as it was

- **WHEN** on the web the user pans the map, opens Profile and selects Map again
- **THEN** the map shows the same place at the same zoom, without loading again

#### Scenario: Badge on Contacts

- **WHEN** a friend request is pending for the user
- **THEN** Contacts shows "1"

#### Scenario: Labels follow the language

- **WHEN** the app language changes to German
- **THEN** the tabs read "Karte", "Kalender", "Kontakte" and "Profil"

### Requirement: Map menu within thumb reach

On iOS and Android the Map tab SHALL show a menu button in the bottom-trailing corner, within thumb
reach, right above the tab bar; the other tabs SHALL show none. It SHALL open a menu of Offline maps
and Map layers, the first nearest the button. Choosing an item SHALL close the menu and open its
destination as a sheet. On Android the button SHALL tell assistive technology whether the menu is
open. The web app SHALL show no menu: its map button opens the map sheet (`map-integration`), and
Profile holds the inbox and feedback.

#### Scenario: Opening the menu one-handed

- **WHEN** the user taps the menu button on the Map tab
- **THEN** the menu opens above the button with Offline maps nearest to it, then Map layers

#### Scenario: Only the map has a menu

- **WHEN** the Calendar, Contacts or Profile tab is shown
- **THEN** there is no menu button

#### Scenario: Liquid Glass on iOS

- **WHEN** the menu button is shown on iOS
- **THEN** it is a Liquid Glass circle as tall as the tab bar, and it opens the system menu out of
  its glass, with icons in the text color

#### Scenario: FAB menu on Android

- **WHEN** the user opens the menu on Android
- **THEN** its items unfold upwards one after another and the button turns into a close button

#### Scenario: No speed dial on the web

- **WHEN** the map shows on the web
- **THEN** there is no speed-dial menu; the inbox and feedback are reached from Profile

#### Scenario: Choosing a destination

- **WHEN** the user chooses Map layers in the open menu
- **THEN** the menu closes and the map layers sheet opens

#### Scenario: Dismissing the menu

- **WHEN** the menu is open and the user taps outside it, presses Back (Android) or uses the
  VoiceOver escape gesture (iOS)
- **THEN** the menu closes without opening anything, and Back does not leave the screen

#### Scenario: Reopening while it closes

- **WHEN** the user taps the button on Android again while the menu's items are still folding away
- **THEN** the menu opens again instead of disappearing

#### Scenario: Leaving the tab closes the menu

- **WHEN** the menu is open and the user switches tabs, or a destination opens over the map
- **THEN** the menu is closed when the user comes back to the map

#### Scenario: Reduced motion

- **WHEN** the system asks for reduced motion and the user opens the menu on Android
- **THEN** the items appear without travel or scaling, and the pressed button does not shrink

## ADDED Requirements

### Requirement: Places on the web keep their sheets in their place

On the web, a page opened within Contacts or Profile (friend requests, the inbox, feedback) SHALL
open in the same place, and closing it SHALL return to the place's first page. Opening a tour from
a place SHALL show it on the Map, which becomes the selected place. On a phone the navigation bar
SHALL give way while the map is in a task (picking a point, the route step, drawing, creating a
tour, framing an offline region), and a sheet over the map (a tour, the tours list) SHALL cover it.

#### Scenario: Inbox back to Profile

- **WHEN** the user opens the inbox in Profile and closes it
- **THEN** Profile's first page shows, still selected

#### Scenario: Tour from a contact

- **WHEN** the user opens a friend's tour from a contact in Contacts
- **THEN** the Map is selected and the tour's sheet shows over it

#### Scenario: Route step on a phone

- **WHEN** the user starts adding a tour on a phone
- **THEN** the navigation bar hides until the route step, drawing or form ends
