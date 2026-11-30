# app-navigation Specification

## Purpose

How the user moves between the app's places: the Map, Calendar, Contacts and Profile tabs, the
map's menu within thumb reach, and how the destinations beyond the tabs open and close.

## Requirements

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

### Requirement: Destinations open as sheets above the tabs

Inbox, Feedback, Offline maps and Map layers SHALL each open as a sheet above the current tab and
its bottom bar. Closing one SHALL return to the tab it was opened from. Each SHALL have its own
address; opened from a link, it SHALL have the map beneath it, and closing it SHALL show the map.

#### Scenario: Closing returns to the tab

- **WHEN** the user opens Map layers from the menu and closes it
- **THEN** the map is shown again

#### Scenario: Opening from a link

- **WHEN** the app is opened at the inbox's address and the user closes the inbox
- **THEN** the map is shown

### Requirement: Places are for a signed-in user

Every place and destination in this capability SHALL be shown to a signed-in user only. Until the
user signs in, the sign-in screens (see `auth`) SHALL take their place: for a signed-out user this
requirement takes precedence over "App opens on the map" and "Opening on the calendar from a link"
(Map, Calendar, Contacts and Profile tabs) and over "Opening from a link" (Destinations open as
sheets above the tabs), which apply from the moment the user is signed in.

#### Scenario: Signed-out user opens the app

- **WHEN** a signed-out user opens the app
- **THEN** the email screen is shown instead of the Map, without the tab bar

#### Scenario: Signed-out user opens a link to a place

- **WHEN** a signed-out user opens the app at the calendar's or the inbox's address
- **THEN** the email screen is shown, and signing in opens the Map

#### Scenario: Signed-in user opens the app

- **WHEN** a signed-in user opens the app
- **THEN** the Map tab is shown and marked as selected, as for any other launch

### Requirement: Each tab keeps its own navigation stack
Calendar, Contacts and Profile SHALL each be a navigation stack: a large title that collapses on scroll, actions in the navigation bar, a system search field where the tab is searchable (Contacts), and detail screens pushed with the system transition and an edge-swipe back. Switching tabs SHALL keep each stack where the user left it.

#### Scenario: Contact detail and back
- **WHEN** the user opens a contact from the Contacts tab and swipes from the leading edge
- **THEN** the detail pops back to the list at the same scroll position

#### Scenario: Tab switch keeps place
- **WHEN** the user leaves a contact's detail for the Map tab and comes back
- **THEN** the contact's detail is still shown

### Requirement: The map's sheets leave the map live
The tours list and a tour's detail SHALL open as sheets over the Map tab with a medium and a large height; at the medium height the map beside the sheet SHALL stay pannable and tappable. Creating or editing a tour SHALL open full screen with Cancel and Save in the navigation bar; the route step, point picks and track drawing SHALL run on the live map with a sheet (tour-creation-flow).

#### Scenario: Pan while a tour is open
- **WHEN** a tour's detail sheet is at its medium height and the user pans the map
- **THEN** the map moves and the sheet stays open

#### Scenario: Cancel discards
- **WHEN** the user cancels a tour form with unsaved changes
- **THEN** the system asks to discard the changes before closing

### Requirement: A tap beside the sheets closes them
A tap on the map where there is no tour, cluster or ski route SHALL close the sheets over the map, as Apple Maps lets go of a place; while a step runs on the map (route, drawing, framing a region) the map's taps SHALL belong to the step.

#### Scenario: Tap beside a tour
- **WHEN** a tour's detail sheet is at its medium height and the user taps an empty spot on the map
- **THEN** the sheet closes; a tap on another tour's marker opens that tour instead

### Requirement: Unread inbox entries badge the Profile tab
The Profile tab item SHALL carry the inbox's badge (unread, not stale entries, capped at "9+", hidden at zero), and the Inbox row in the Profile tab SHALL show the same count.

#### Scenario: New friend request
- **WHEN** a friend request arrives while the user is on the Map tab
- **THEN** the Profile tab shows a badge "1" and the Inbox row in Profile shows "1"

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
