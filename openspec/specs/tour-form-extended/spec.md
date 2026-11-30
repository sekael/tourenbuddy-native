## Purpose

Tour creation and edit form with the extended field set, validation, and Swiss-topo-aware coordinate input.

## Requirements

### Requirement: Start and end point metadata auto-fetch

When the user confirms a start or end point pick, the tour form SHALL set the point at once and look up its name and elevation from Swisstopo, each field on its own, with the same loading, failure and typed-value rules as the goal's name and elevation fields.

#### Scenario: Start point pick auto-fills metadata

- **WHEN** the user confirms a `start` location pick
- **THEN** the form SHALL call the elevation service and name-suggestion service for the picked coordinates and fill the start point's name and elevation fields as each answers

#### Scenario: End point pick auto-fills metadata

- **WHEN** the user confirms an `end` location pick
- **THEN** the form SHALL call the elevation service and name-suggestion service for the picked coordinates and fill the end point's name and elevation fields as each answers

#### Scenario: Service failure leaves metadata null

- **WHEN** elevation or name suggestion fails for a start or end pick
- **THEN** the corresponding field SHALL stay empty with the manual-entry placeholder, the draft value SHALL be null, and the coordinate SHALL still be stored

#### Scenario: Removing a point stops its lookups

- **WHEN** the user removes a start or end point while its lookups are running
- **THEN** the requests SHALL be aborted and no late answer SHALL be saved with the draft

### Requirement: Start and end point rows display metadata

When a start or end point has an associated name and/or elevation, the tour form row for that point SHALL display them alongside the coordinates.

#### Scenario: Start point with name and elevation

- **WHEN** the form renders a start point that has both `startPointName` and `startPointElevation`
- **THEN** the row SHALL show the name and elevation in addition to the coordinates

#### Scenario: Start point with coordinates only

- **WHEN** the form renders a start point with null name and null elevation
- **THEN** the row SHALL show only the coordinates

### Requirement: Elevation field with auto-fill indicator

The tour creation dialog SHALL display an elevation number input. When auto-filled from Swisstopo, it SHALL show a subtle indicator (e.g., icon or label) that the value was auto-retrieved.

#### Scenario: Auto-filled elevation displayed

- **WHEN** elevation was auto-retrieved
- **THEN** the field SHALL show the value with an auto-fill indicator
- **AND** the user SHALL be able to edit the value

#### Scenario: Manual elevation entry

- **WHEN** no auto-fill is available
- **THEN** the field SHALL be empty with placeholder "Elevation (m)"

### Requirement: Description textarea

The tour creation dialog SHALL include a multi-line textarea for description/guide text.

#### Scenario: User enters description

- **WHEN** the user types text into the description field
- **THEN** the value SHALL be stored in the draft as plain text

### Requirement: Season chip selector

The tour form SHALL include season chips (Winter, Spring, Summer, Autumn) supporting
multi-select. While the chips are automatic they SHALL follow the planned date and end date
(Dec–Feb winter, Mar–May spring, Jun–Aug summer, Sep–Nov autumn; a span selects every season it
touches). The chips SHALL be automatic when the form opens without seasons or with exactly the
dates' seasons, and SHALL stop following the dates once the user taps a chip.

#### Scenario: Multiple seasons selected

- **WHEN** the user taps Winter and Spring chips
- **THEN** both SHALL be highlighted and `seasons` SHALL contain `['winter', 'spring']`

#### Scenario: Toggle season off

- **WHEN** the user taps an already-selected season chip
- **THEN** it SHALL be deselected and removed from the seasons array

#### Scenario: Season from the date

- **WHEN** a new tour gets the planned date 13 March
- **THEN** Spring SHALL be selected without a tap

#### Scenario: A span across seasons

- **WHEN** the dates run from 26 February to 2 March
- **THEN** Winter and Spring SHALL be selected

#### Scenario: The user's choice wins

- **WHEN** the user has tapped a season chip and then changes the date
- **THEN** the seasons SHALL stay as the user set them

### Requirement: Visual grouping of point sections

The tour form SHALL render each of goal, start point, and end point inside a distinct visual container so that name and elevation inputs are unambiguously scoped to one point. Each container SHALL display a header consisting of an icon and the section title, and SHALL use a distinct accent color so the three sections are visually separable at a glance.

#### Scenario: Three sections visually distinct

- **WHEN** the form renders with all three of goal, start, and end populated
- **THEN** each of the three SHALL be wrapped in its own card-style container with a colored left-border accent and an icon-prefixed header reading the section's localized title (Goal / Start Point / End Point — Landing when the way down is flown)

#### Scenario: Goal elevation belongs to goal section

- **WHEN** the form renders the goal section
- **THEN** the goal elevation input SHALL be located inside the goal section's container (not floating between the goal coordinates and the start point section)

### Requirement: Equipment textarea

The tour creation dialog SHALL include a multi-line textarea for equipment/gear lists.

#### Scenario: User enters equipment

- **WHEN** the user types equipment text
- **THEN** the value SHALL be stored in the draft

### Requirement: Notes textarea

The tour creation dialog SHALL include a multi-line textarea for miscellaneous notes.

#### Scenario: User enters notes

- **WHEN** the user types notes
- **THEN** the value SHALL be stored in the draft

### Requirement: GPX upload control

The tour creation dialog SHALL include a file upload button for GPX files.

#### Scenario: GPX file selected

- **WHEN** the user selects a GPX file
- **THEN** the filename SHALL be displayed with a remove button
- **AND** a preview indicator SHALL confirm successful parsing

### Requirement: Adaptive form layout

The form SHALL organize fields into logical sections and remain usable regardless of which optional fields the user fills.

#### Scenario: Mobile layout

- **WHEN** the dialog is displayed on mobile (viewport < 600px)
- **THEN** it SHALL render as a full-screen sheet with scrollable content

#### Scenario: Desktop layout

- **WHEN** the dialog is displayed on desktop (viewport >= 600px)
- **THEN** it SHALL render as a centered dialog with scrollable content and max-width 560px

#### Scenario: Minimal fields filled

- **WHEN** the user only fills the tour type and confirms
- **THEN** the form SHALL submit without validation errors on empty optional fields

### Requirement: Attachments section in tour form

The tour creation/edit form SHALL include an "Attachments" section allowing the user to add, delete, and reorder up to 5 attachments (png/jpeg/pdf, ≤10 MB each) for the tour.

#### Scenario: Add attachment from form

- **WHEN** the user taps the add-attachment control and selects a valid file
- **THEN** the file SHALL be uploaded and SHALL appear in the section as a thumbnail/row with filename

#### Scenario: Delete from form

- **WHEN** the user taps the delete control on an attachment row
- **THEN** the attachment SHALL be removed from the list and from storage

#### Scenario: Reorder from form

- **WHEN** the user drags an attachment row to a new position
- **THEN** the new order SHALL persist after the form is closed and reopened

#### Scenario: Limit reached in form

- **WHEN** the tour already has 5 attachments
- **THEN** the add control SHALL be disabled with a user-visible explanation

#### Scenario: Invalid file in form

- **WHEN** the user selects a file that is too large or of disallowed type
- **THEN** an inline error SHALL be shown AND no upload SHALL occur

#### Scenario: Available during create

- **WHEN** the user is creating a new tour (no `tour_id` yet)
- **THEN** the attachments section SHALL be available and uploads SHALL associate with the tour upon save (or be deferred until the tour row exists, per implementation)

### Requirement: End-date input for multi-day tours

The tour form SHALL render, adjacent to the planned-date input, a second optional date input
for the end of the tour, labelled distinctly from the planned (start) date. Leaving it empty
SHALL produce a single-day tour (`endDate === null`).

The end-date input SHALL carry a `min` attribute bound to the current planned-date value, and
the form SHALL additionally reject submission when the end date precedes the planned date,
surfacing a localized validation message and keeping the user on the form. The `min`
attribute alone SHALL NOT be relied upon, as a typed value can bypass it.

Clearing the planned date SHALL NOT silently strand an end date: when the planned date is
empty, the end date SHALL be cleared as well.

#### Scenario: End date left empty

- **WHEN** the user saves a tour with a planned date and no end date
- **THEN** the resulting draft SHALL carry `endDate === null` and the tour SHALL be persisted
  as a single-day tour

#### Scenario: End date before start date

- **WHEN** the user enters an end date earlier than the planned date and submits
- **THEN** the form SHALL NOT submit, SHALL display a localized validation message on the
  end-date field, and no write SHALL be dispatched

#### Scenario: Planned date cleared while an end date is set

- **WHEN** the user clears the planned date on a tour that has an end date
- **THEN** the end date SHALL be cleared too, so no tour is saved with an end but no start

#### Scenario: Editing an existing multi-day tour

- **WHEN** the form opens for a tour with a planned date and an end date
- **THEN** both inputs SHALL be pre-filled with those dates

### Requirement: Location pick preserves unsaved form edits

Opening, finishing or cancelling the route step from the tour create, edit or suggest form SHALL
NOT discard any value the user has entered but not yet saved. After it, every field SHALL show the
value it had before, except the points and track the step changed. This SHALL hold on every
platform and viewport.

#### Scenario: Route step during creation keeps partners and activity type

- **WHEN** the user creates a tour on a mobile viewport, selects partners and an activity type, then moves the start in the route step and taps Done
- **THEN** the form SHALL show the selected partners and activity type unchanged
- **AND** the start point SHALL be where the route step left it

#### Scenario: Route step during tour edit keeps edits

- **WHEN** the user edits an existing tour on a mobile viewport, changes the notes, then sets an end point in the route step
- **THEN** the changed notes SHALL still be in the form

### Requirement: Way up and way down in the form

With two or more activities selected, the form SHALL let the user set each activity to up, both
or down. Untouched activities SHALL default to both, except paragliding with others (paragliding
down, the others up) and, without paragliding, hiking with mountain biking (the bike down, the
others up). All activities on both legs SHALL save as an unsplit tour.

#### Scenario: Hike & fly in two taps

- **WHEN** the user selects hiking and paragliding
- **THEN** hiking SHALL be set to up and paragliding to down without further taps

#### Scenario: Hike & bike carried up

- **WHEN** the user selects hiking and mountain biking
- **THEN** hiking SHALL be set to up and mountain biking to down, and the tour SHALL save them so

#### Scenario: The landing

- **WHEN** the way down is paragliding only
- **THEN** the end point SHALL be labelled as the landing

### Requirement: The picker saves what it shows

The form SHALL NOT offer a way that leaves a leg without activity. An activity removed and added
back SHALL return to its way; a removal that leaves a leg empty SHALL show, and save, the defaults.

#### Scenario: No way without activity

- **WHEN** hiking goes up and mountain biking is the only activity on the way down
- **THEN** mountain biking's "up" SHALL be unavailable, and reopening the saved tour SHALL show the same ways

### Requirement: Distance from the goal

The form SHALL show how far the start and end points lie from the goal, as a warning past 20 km.

#### Scenario: A landing in the wrong valley

- **WHEN** the landing picked from the search is a commune centre 50 km from the goal
- **THEN** the landing row SHALL warn with that distance

### Requirement: A lone glider's climb

With paragliding as the only activity, the form SHALL offer "down" (on foot or by lift to the
launch at the goal, the default, saved unsplit) or "both" (flown from the start in thermals,
saved as paragliding on both legs).

#### Scenario: Thermal flight from the valley

- **WHEN** the user plans a flight from the valley, climbing in thermals to the goal and landing below
- **THEN** choosing "both" SHALL save the climb as flown, and the detail SHALL read "↑ [glider]" and "↓ [glider]"

### Requirement: Activity type chip selector

The tour form (create, edit and suggest) SHALL show one chip per activity type supporting multi-select: tapping an unselected chip adds that type, tapping a selected chip removes it. Zero, one or several types MAY be selected. The saved list SHALL follow the chips' display order, regardless of the order in which they were tapped.

#### Scenario: Select two activities

- **WHEN** the user taps Hiking and then Ski Tour and saves
- **THEN** the tour SHALL be saved with both types, Ski Tour first (display order)

#### Scenario: Deselect an activity

- **WHEN** the user taps an already-selected activity chip
- **THEN** that type SHALL be removed and the other selected types SHALL stay selected

#### Scenario: Clear every activity

- **WHEN** the user deselects every activity chip and saves
- **THEN** the tour SHALL be saved with no activity type

#### Scenario: Edit form shows saved activities

- **WHEN** the user opens the edit form of a tour with several types
- **THEN** every saved type's chip SHALL be shown selected

### Requirement: Form order

The tour form SHALL ask where, then what, then how, then when, then who, each in a section of its own: the name with the goal's height; the activities with their ways and the grade; the route (track, start, end); planned date with start time, end date and seasons; partners; visibility; then description, equipment, notes and attachments. No section SHALL mix fields of two of these, such as the height with the partners. The web form, too, asks the grade in the activities' section, above the route (owner, 2026-11-26).

#### Scenario: Date near the top

- **WHEN** the creation form opens after a goal pick
- **THEN** the date SHALL come right after the route, before partners and visibility

#### Scenario: Height with the name

- **WHEN** the user opens a tour's edit form
- **THEN** the goal's height SHALL sit in the name's section, and the partners SHALL have a section of their own after the dates and seasons

#### Scenario: Track before the points

- **WHEN** the creation form opens on the web after a goal pick
- **THEN** the track SHALL come right after the activities, before start and end

### Requirement: Grade field

The form SHALL have an optional grade field (at most 20 characters). It SHALL offer the selected
activities' scales as chips — T1–T6 for hiking and trail running; L, WS, ZS, S, SS, AS, EX for
ski touring, splitboarding, ski mountaineering and mountaineering; S0–S5 for mountain biking —
and a tap SHALL set the grade to the chip. Climbing SHALL get an example placeholder instead of
chips. Without a scale the field SHALL stay free text.

#### Scenario: Hiking

- **WHEN** the user selects Hiking
- **THEN** chips T1 to T6 SHALL be offered and tapping T4 SHALL set the grade to "T4"

#### Scenario: Mixed activities

- **WHEN** the user selects Hiking and Mountain biking
- **THEN** both scales SHALL be offered

#### Scenario: Modifiers stay typable

- **WHEN** the user taps ZS and types "-"
- **THEN** the grade SHALL be "ZS-"

### Requirement: Start time

The form SHALL have an optional start time beside the planned date. It SHALL be disabled without
a planned date and cleared with it.

#### Scenario: Clearing the date

- **WHEN** the user clears the planned date
- **THEN** the start time SHALL be cleared too

### Requirement: Ways up and down beside the activities

With two or more activities selected, or paragliding alone, the form SHALL show a "Way up and down"
section right after the activities, with no page or menu to open: one line per activity (paragliding
last) in the activity's own glyph and colour, above a switch "Up | Both | Down" ("Both | Down" for
a lone glider) that one tap changes. An edited tour SHALL start from its saved ways.

#### Scenario: Skitour & fly at a glance

- **WHEN** the user selects ski touring, then paragliding
- **THEN** the section SHALL appear under the activities with ski touring on "Up" and paragliding on
  "Down", without opening anything

#### Scenario: A pick that stays

- **WHEN** the user sets hiking to "Both" on a hike & fly, then adds mountain biking
- **THEN** hiking SHALL stay on "Both" and mountain biking SHALL take its default, "Up"

### Requirement: A greyed way says why

A part of the switch that would leave a way without activity SHALL show greyed and take no tap;
the section's footer SHALL explain the three ways and that each way needs an activity.

#### Scenario: The only way down

- **WHEN** paragliding is the only activity on the way down
- **THEN** its "Up" SHALL be greyed, and tapping it SHALL change nothing

### Requirement: A flown way ends at the landing

When the way down includes paragliding, the route's end SHALL read as the landing ("Landeplatz") in
the route step, the form and the tour sheet; the route step SHALL ask where the user lands, and
neither it nor the drawing SHALL offer the way back to the start. The form's start and end SHALL say how far they lie from the goal, and past
20 km ask whether the place is right.

#### Scenario: Hike & fly to the valley

- **WHEN** the user plans hiking up and paragliding down, then sets the end in the valley
- **THEN** the route step's end row SHALL read "Landeplatz" with no "Rundtour" offered, and the form
  SHALL show "Landeplatz · 2,4 km vom Ziel" under the place's name

#### Scenario: A landing in the wrong valley

- **WHEN** the landing found by a search lies 35 km from the goal
- **THEN** the form SHALL show "35 km vom Ziel – stimmt der Ort?" under it

### Requirement: Start, goal and end move in the route step only
On every platform the form SHALL show start, goal and end and offer "Change route on the map", the
route step; it SHALL offer no other way to set, move or remove them, so they stay on the tour's
track. Their names and heights SHALL stay editable in the form. A saved or uploaded track SHALL open
in the route step as a line to edit: its points on the line, a moved one rerouting only the legs it
touches.

#### Scenario: Editing the start of a tour with a track
- **WHEN** the user edits a tour with a GPX track and taps "Change route on the map"
- **THEN** the route step shows the track with its start, goal and end on it, and moving the start reroutes only its leg; Done shows the new start in the form, named and measured

#### Scenario: No controls of its own
- **WHEN** the form shows a tour with a start and no end
- **THEN** it offers no pick, remove, suggestion, "Set by hand" or "Round trip" for them

#### Scenario: A GPX file's ends
- **WHEN** the user picks a GPX file whose line starts in another valley than the tour's start
- **THEN** the start moves to the line's first point, named and measured anew

### Requirement: The route step suspends the form
While the route step is open from a tour's form (create, edit or suggest), the form SHALL collapse
to its header with its inputs disabled and no way to dismiss or submit it, and SHALL keep every
value entered; Done applies what the step changed, cancel nothing.

#### Scenario: Notes kept
- **WHEN** the user edits a tour's notes, opens the route step and cancels it
- **THEN** the form shows the edited notes and the points as they were
