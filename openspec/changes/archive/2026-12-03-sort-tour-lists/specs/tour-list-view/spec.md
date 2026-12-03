# Spec Delta

## ADDED Requirements

### Requirement: Sorting the tours list
The tours list SHALL offer, above its rows on both tabs, a sort row that picks one of two orders:
"upcoming first" (the default) and "name". The current choice SHALL be shown in the row (native:
the system menu marks it). The list SHALL show its rows, after search and filters, in the chosen
order.

In "upcoming first", a tour SHALL count as ahead when the last day of its planned span (its end
date, else its planned date) is today or later, by local calendar day; ahead tours SHALL come first
from the soonest planned date, then past tours from the most recent planned date back, then tours
without a planned date (including friends' tours whose date the viewer may not see), ordered by
name. In "name", names SHALL compare ignoring case and accents with numbers in numeric order, and
unnamed tours SHALL come last. Ties SHALL fall back to name, so the order never depends on how the
database returned the rows. An outing's row SHALL sort by the outing's name and by the span of its
segments.

The choice SHALL apply to both tabs, SHALL NOT be cleared when search and filters are, and SHALL be
remembered on the device (web: in the browser) across launches.

#### Scenario: Default order
- **WHEN** the user opens the list without having picked an order, and has tours planned for next
  week and next month, one done last week and one without a date
- **THEN** the sort row says "Nächste zuerst", and the rows are next week's, next month's, last
  week's, then the undated tour

#### Scenario: A tour running today
- **WHEN** a multi-day tour started yesterday and ends tomorrow
- **THEN** it is listed among the tours ahead, before next week's

#### Scenario: Sort by name
- **WHEN** the user picks "Name" from the sort row
- **THEN** the rows run A to Z by name ("Äbeni Flue" between "Abendberg" and "Balmhorn",
  "Tour 2" before "Tour 10"), and the sort row says "Name"

#### Scenario: Sort applies after filtering
- **WHEN** the user filters to ski tours and sorts by name
- **THEN** only ski tours are listed, A to Z

#### Scenario: The choice outlives search and filters
- **WHEN** the user sorts by name, closes the list and reopens it, or switches to Friends
- **THEN** the list is still sorted by name, while search and filters were reset as before

#### Scenario: Remembered across launches
- **WHEN** the user sorts by name and the app is quit and launched again (web: the page reloaded)
- **THEN** the list opens sorted by name

#### Scenario: Nothing to sort
- **WHEN** the tab has no tours, or search and filters leave none
- **THEN** no sort row is shown, only the empty state

## MODIFIED Requirements

### Requirement: Tours list overlay

A `TourListSheet` component SHALL render inside `AdaptiveOverlay` with the title "Tours" and display every tour returned by `useToursStore.tours` for the authenticated user. The component SHALL emit a `close` event when the user dismisses the overlay.

Tour rows SHALL show the tour's planned date when it has one, so the list's date order can be read: a single-day tour its day with the weekday, a multi-day tour its span from planned date to end date (owner, 2026-12-03); the year only when the date or span leaves the current year. The activity-type avatar stays the row's identity at a glance.

The tour list SHALL own its own scroll container rather than scrolling within the shell's. The header block (tabs, search, filters trigger) SHALL sit outside that scroll container, and SHALL therefore remain visible without `position: sticky`.

#### Scenario: List scrolls within its own region

- **WHEN** the list holds more rows than fit
- **THEN** the rows SHALL scroll within the list's own scroll container
- **AND** the header block SHALL remain visible without moving

#### Scenario: No content bleeds through the header

- **WHEN** the user scrolls the rows to any offset, at any sheet snap point
- **THEN** no row content SHALL be visible above or through the header block

#### Scenario: Add-tour icon rendered in sheet header

- **WHEN** `TourListSheet` is mounted for an authenticated user
- **THEN** an icon-only Add-tour button SHALL be visible in the sheet header, adjacent to the close button
- **AND** SHALL NOT appear inside the scrollable list region

#### Scenario: A dated tour shows its date

- **WHEN** a row renders for a tour planned for 14 March of the current year
- **THEN** its subtitle shows that date without the year

#### Scenario: A multi-day tour shows its span

- **WHEN** a row renders for a tour planned from 2 to 4 December of the current year
- **THEN** its subtitle shows the span from 2 to 4 December rather than its first day alone

### Requirement: Tours list sheet on native
The tours list SHALL open as a sheet over the map with a segmented control (Mine, Friends), a system search field by tour name and partner, a Filters button with a badge counting active categories, and Add in its navigation bar; focusing the search SHALL raise the sheet to its large height. Rows SHALL show the PWA row's content: activity avatar, name, grade and subtitle, the owner and date line on friends' tours, a pending-suggestion count, and the planned date (a multi-day tour: its span) on own tours.

#### Scenario: Search a partner
- **WHEN** the user types a partner's first name into the search field
- **THEN** only tours with that partner remain and the sheet stands at its large height

#### Scenario: An uncrowded bar
- **WHEN** the user opens the tours list on an iPhone
- **THEN** Filters stands at the bar's leading edge and Add at its trailing edge, the Mine | Friends switch between them, and there is no close button: the sheet closes with a swipe down

#### Scenario: Swipe to complete
- **WHEN** the user swipes an own tour row from the leading edge and taps Complete
- **THEN** the tour is marked completed, as from its detail
