# Spec Delta

## ADDED Requirements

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
