# tour-partner-message Specification

## Purpose
TBD - created by archiving change group-message-partners. Update Purpose after archive.

## Requirements

### Requirement: Message every partner of a tour at once
On iOS and Android, the detail of a tour the user owns SHALL offer, at the end of its partners
section, one action that opens the system's message composer (iOS: over the app, returning to the
tour when sent or cancelled; Android: the messaging app) with a new message addressed to all of
the tour's partners who have a valid phone number, when the tour has two or more partners. Each
partner SHALL be addressed once, by their primary valid phone number. The message text SHALL be
pre-filled with the tour's name and, when the tour has a planned date, its date (a multi-day tour:
its date span), so the conversation states its tour; the user edits and sends it in the messaging
app. The app SHALL NOT send anything itself. A friend's tour, a tour with fewer than two partners
and the web app SHALL NOT show the action.

#### Scenario: All partners have a number
- **WHEN** the owner taps "Message everyone" on a tour with three partners who all have a phone
  number
- **THEN** the message composer opens a new message to those three numbers, its text reading the
  tour's name and planned date

#### Scenario: Some partners have no number
- **WHEN** the tour has three partners and one of them has no valid phone number
- **THEN** the action names that partner as without a number, and a tap addresses the other two

#### Scenario: No partner has a number
- **WHEN** none of the tour's partners has a valid phone number
- **THEN** the action is shown disabled and says that no partner has a phone number

#### Scenario: Tour without a date
- **WHEN** the tour has no planned date
- **THEN** the pre-filled text is the tour's name alone

#### Scenario: Device cannot send messages
- **WHEN** the device cannot send messages (no SMS or iMessage set up, or the iOS Simulator)
- **THEN** a tap says that messages are not available on this device, and nothing else happens

#### Scenario: A friend's tour
- **WHEN** the user views a friend's tour on which they are a partner
- **THEN** no "Message everyone" action is shown
