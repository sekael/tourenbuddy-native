# adaptive-lists-forms Specification

## Purpose
TBD - created by archiving change port-app-features. Update Purpose after archive.

## Requirements

### Requirement: Lists and forms use system components on iOS
On iOS, every screen that is a list or a form (settings, contacts, inbox, tour lists, the tour form, sheets with fields) SHALL be built from the system's grouped list and form, so rows, separators, row heights, swipe actions, context menus, Dynamic Type, haptics and VoiceOver behave as in the system apps. Android SHALL render the same screens with Material 3 list items. Feature screens SHALL use the shared adaptive components and SHALL NOT branch on the platform.

#### Scenario: A settings row on iOS
- **WHEN** the Profile tab shows its Language row on an iPhone
- **THEN** it is a system grouped-list row with the current language as its value and a disclosure chevron

#### Scenario: Rows read in the label colour
- **WHEN** a list shows rows that open something (a tour, a contact, a setting) or offer a choice
- **THEN** their titles are in the label colour (black in light mode) with secondary-grey subtitles and chevrons, as in Settings; only a plain action row ("Round trip", "Reset") is in the app's tint

#### Scenario: Swipe to delete
- **WHEN** a user swipes an inbox entry or a contact row from the trailing edge on iOS
- **THEN** the system swipe action appears and a full swipe runs the destructive action

#### Scenario: Same screen on Android
- **WHEN** the same screen renders on Android
- **THEN** it shows Material 3 list items with the same rows, values and actions

#### Scenario: Web keeps the PWA's lists
- **WHEN** the same screen renders in the web app
- **THEN** it shows the PWA's lists and forms (`web-app`), not Material 3 list items

### Requirement: Content that is not a list stays content
Views with no system counterpart (the map, the month grid, the seasons chart, the elevation profile, coach marks) SHALL be drawn by the app on every platform, using the design tokens, and SHALL sit inside system lists and sheets where they appear in one, never replacing the list with a look-alike.

#### Scenario: Elevation profile in the tour detail
- **WHEN** a tour with a track shows its elevation profile in the detail sheet
- **THEN** the profile is drawn by the app at the top of the sheet, under the tour's overview and above the system list

### Requirement: Empty and loading states
Lists SHALL show a system empty state (symbol, title, description, optional action) when they have no rows, and SHALL keep their last rows while refreshing instead of flashing empty.

#### Scenario: No contacts yet
- **WHEN** a new user opens the Contacts tab
- **THEN** an empty state explains contacts and offers "Add contact" and "Import"

### Requirement: Date rows open their calendar in the list
On iOS, a date or time row in a list or form (the tour form's start date, end date and start time,
the tour filter's "from" and "to") SHALL show its value beside its title and SHALL open its picker
inside the list, directly under the row, as Reminders does: a calendar for a date, a wheel for a
time. A second tap on the row SHALL close it. Only one picker SHALL be open at a time. The picker
SHALL NOT float over the list.

#### Scenario: Calendar under the row
- **WHEN** the user taps "Start date" in the tour form on an iPhone
- **THEN** a calendar opens in the list under the row, and the rows below move down to make room

#### Scenario: One picker at a time
- **WHEN** the start date's calendar is open and the user taps "End date"
- **THEN** the start date's calendar closes and the end date's calendar opens, in one tap

#### Scenario: A tap beside the calendar
- **WHEN** a calendar is open and the user taps a season chip below it
- **THEN** only that chip changes; nothing else is selected

### Requirement: An empty date row fills in a day
A tap on an empty date row SHALL fill in today, or the earliest day the row allows (the start
date, for the end date), and open its picker in the same tap (owner, 2026-12-03). What depends on
the date, such as the tour filter's count, SHALL update at once.

#### Scenario: Empty row
- **WHEN** the user taps the empty "from" date in the tour filter
- **THEN** it holds today, its calendar is open, and the filter already counts the tours from today

### Requirement: Optional dates can be cleared
A date or time row the user may leave empty SHALL show a clear button while it holds a value, with
a tap area of at least 44 pt. Clearing SHALL close the row's picker and empty the row; rows that
depend on it follow their own rules (`tour-form-extended`: clearing the start date clears the end
date and the start time).

#### Scenario: Clearing an optional date
- **WHEN** the user taps the clear button of a set end date
- **THEN** the end date is empty, its calendar is closed, and the start date keeps its value

### Requirement: Date rows at the largest text sizes
At the accessibility text sizes, a date row's value SHALL sit under its title instead of beside
it, so neither is cut off.

#### Scenario: Largest text size
- **WHEN** the text size is one of the accessibility sizes
- **THEN** each date row shows its title and, under it, its full value
