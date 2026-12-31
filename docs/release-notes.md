# Release notes

What users see when a new version reaches them, and the running log it is written from (owner,
2026-12-14).

## How users see them

The app carries its release notes in `src/features/notifications/data/release-notes.ts`
(`RELEASE_NOTES`, copy in `releaseNotes.<id>` of every catalog). The last entry is the current
note. On the first start of a build that carries a newer note, on iOS, Android or the web, the app
records it in the user's inbox (`record_release_note`, `docs/notifications.md`, "Release notes").
A version without a new note shows nothing.

## The running log

Every pull request with a change users can see adds one line under "Unreleased" below, in the same
pull request:

- `YYYY-MM-DD · #<issue> · <platforms> · <what changed for the user>`
- Platforms: iOS, Android, web (all three when the feature ships everywhere, as it should).
- One sentence in plain English, the user's words, no internals or version numbers. Add an icon
  name from `src/core/adaptive/icons.ts` in brackets when one fits, for the note's highlight.
- Fixes users would notice count too; refactors, tests, docs and backend-only changes don't.

## At release

Before testing the last release candidate (`docs/publishing.md`, "Release flow"; the
release pull request opens with this reminder), turn "Unreleased" into one in-app note, in a pull
request of its own (`docs: release notes for <month>`):

1. Append an entry to `RELEASE_NOTES`: `id` `YYYY-MM-<slug>`, `since` today, 2–4 `features`
   (the log's biggest changes, each with an icon). Never edit or remove an older entry: inbox rows
   still point at it.
2. Write its copy (`title`, `intro`, one `title` and `body` per feature) in `src/locales/en.json`,
   `de-CH.json` and both catalogs in `src/locales/web/`. The copy never names a version.
3. Move the log's lines under a heading with the note's id, newest first.

## Unreleased

## Released

### `2026-12-safer-clearer`

The in-app note for 1.9.0 (release pull request #133): better protected data [lock], friendships
that end cleanly [block], nothing lost when saving fails [check_circle], names in full
[auto_awesome].

- 2026-12-29 · #100 · iOS, Android, web · The tour form takes elevations from 0 to 5000 m and says so
  at the field, instead of failing when you save
- 2026-12-29 · #100 · iOS, Android, web · Your first and last name in the profile can each have up
  to 100 characters
- 2026-12-29 · #100 · iOS, Android, web · A saved contact who is on TourenBuddy always offers the
  friend request; "Save contact only" no longer shows there, where one tap hid the request for good
- 2026-12-29 · #100 · web · On a computer, the menu at the left, the panels beside it and the
  guided tour's notes grow a little with the browser's text size, so long words such as
  «Benachrichtigungen» stay in one piece and the recommendation limits fit their panel
- 2026-12-28 · #100 · iOS, Android, web · When saving, deleting or sending a request fails, the
  app says so in plain words in your language instead of showing a technical message
- 2026-12-28 · #100 · iOS, Android, web · The privacy policy names the daily backup of the app's
  data: encrypted by us, kept in Switzerland, deleted after 30 days
- 2026-12-28 · #100 · iOS, Android, web · Marking a tour as done or private, and the notification
  switches, now say when the change could not be saved
- 2026-12-28 · #100 · web · Reloading the page while planning a route keeps the route instead of
  showing an error
- 2026-12-28 · #100 · web · With large text (200 %), titles, names, buttons and warnings stay
  whole on every main screen: long words wrap, buttons and fields move under their label instead
  of covering it, and a sheet with a long title scrolls as a whole
- 2026-12-28 · #100 · iOS, Android, web · A linked tour shows your buddy's name right away, no
  longer "Unknown buddy" for a moment
- 2026-12-28 · #100 · web · A friend's contact stays marked as a friend, and deleting it still
  warns that the friendship ends, also after very many number lookups in one day
- 2026-12-28 · #100 · web · The calendar says when your free days could not be saved
- 2026-12-28 · #100 · iOS, Android · A request to link tours, opened from the inbox, is the first
  thing on the tour's page, with Accept and Decline in reach, and its question can be closed
  without answering [link]
- 2026-12-28 · #100 · iOS, Android, web · When your friends cannot be loaded (a new device
  without a connection), deleting a contact or taking a number off it says so instead of asking
  without the warning that a friendship would end
- 2026-12-27 · #100 · iOS, Android, web · After three friend requests to the same person within a
  week, the app asks you to wait a few days before sending another
- 2026-12-25 · #100 · iOS, Android, web · When a friendship ends, the other person's entries leave
  an open inbox within seconds, not at the next start; after a start on a network the phone calls
  "no internet", the lists catch up as soon as the server answers; on Android a long sheet title
  takes two lines
- 2026-12-24 · #100 · iOS, Android, web · On the map, a long word in a tour's name stays whole
  as long as it fits a line; on the web the name stands under its marker, as in the apps, and
  the marker you tap stays in place while its tour opens
- 2026-12-24 · #100 · iOS, Android, web · The Profile badge counts news about a friend's tour
  from the start instead of adding it a moment later, and the tour list opens on your own tours
  after another account was signed in on the same device
- 2026-12-24 · #100 · web · At 200 % zoom a day's tours open beside the menu, not under it, and
  a "Delete?" question scrolls into view with its buttons; an empty tour list shows its hint
  without scrolling; a double-click on Save no longer reaches the map behind it
- 2026-12-24 · #100 · web · The list of tours that overlap with a friend's shows every tour name
  in full
- 2026-12-24 · #100 · iOS, Android · Lists and the inbox show a name or a message in full instead
  of cutting it after two lines; on iOS a name you typed is no longer hyphenated; and the "+1"
  beside an open tour on the map always opens the list of the other tours there
- 2026-12-24 · #100 · iOS, Android · Suggesting changes to a friend's tour shows its title again
  (the button now reads "Suggest"); on Android, going back from the profile form asks before it
  drops what you typed, and TalkBack reads the name of each switch; on iOS, VoiceOver names the
  points of a route you plan (start, goal, end, waypoint)
- 2026-12-24 · #100 · web · On the map, the list of tours at one spot is laid out again: names in
  full, inside the window and clear of the map's buttons (it showed without its styles)
- 2026-12-23 · #100 · iOS, Android, web · Your data is better protected: blocking someone or
  sending a request no longer shows the name or number of a person you never connected with, and
  nothing of yours stays on a shared device after you sign out [lock]
- 2026-12-23 · #100 · iOS, Android, web · A tour that can't be saved keeps what you typed, closing
  a changed tour asks before discarding it, and a friend request shows that it was sent
  [check_circle]
- 2026-12-23 · #100 · iOS, Android, web · When a friendship ends, what the other person sent you
  leaves your inbox, and their suggestions on your tours are no longer shown; a blocked person can
  no longer become your friend through a request of your own [block]
- 2026-12-23 · #100 · iOS, Android, web · The app says what happened: after accepting a friend,
  after deleting your account, when a friend's tour you have open is no longer shared, and when a
  tour name reaches its length limit; a wrong sign-in code stays in its field to correct
- 2026-12-23 · #100 · iOS, Android, web · Long tour names, file names and calendar entries show in
  full and break at word ends, and the open tour's name on the map stays on screen; at 200 % zoom
  a tour's sheet scrolls as a whole, its editor opens at the top and the map buttons keep clear of
  each other; English labels are written the same way throughout
- 2026-12-23 · #100 · iOS, Android, web · A link request can be answered again on accounts with
  many tours, and a friend request that was withdrawn leaves your inbox [link]
- 2026-12-23 · #100 · web · Messages no longer cover buttons, a failed save says so next to the
  Save button, a second tap on Save no longer closes the tour, and at 200 % zoom the block
  question and the code screen open in view
- 2026-12-23 · #100 · iOS, Android, web · Calmer screens: deleting a friend's contact goes straight
  back to the list, the Profile badge shows its number once, and on the web a friend request sent
  from a new contact confirms itself, a notification link opens its item in a browser that had not
  loaded the app yet, and titles change together with what is under them

### `2026-12-tour-recommendations`

The in-app note for 1.8.0 (release pull request #111): recommendations from your own tours
[partly_cloudy_day], every tour with its conditions [info], your own limits [tune], measured snow
and named sources [ac_unit].

- 2026-12-23 · #88 · web · A tour's sheet shows its details in the same order as the app; on a phone
  its buttons share one row
- 2026-12-23 · #88 · iOS, Android, web · A tour's conditions show at the top of its sheet, next to
  the map: the score, the verdict and the day picked below
- 2026-12-22 · #88 · iOS, Android, web · A tour's conditions start with the verdict and its score
  alone; the day and the reasons are right below, no longer said twice; recommendations show a
  tour's name, region, activity and score, the weather and the rest are on the tour; the day chips
  are all written the same way
- 2026-12-22 · #88 · web · "How to plan a tour" sits under the points, with "Got it" beside its
  title: map, search results, points and "Continue" stay in sight while it is open, nothing is
  squeezed, and it comes back until it was closed; long place names take a second line instead of
  being cut off
- 2026-12-21 · #88 · web · At larger text sizes the tour list wraps tour names, friends' lines, the
  tabs, the sort and filter buttons and the search instead of cutting them off, and after filtering
  it starts at the top again
- 2026-12-21 · #88 · iOS, Android, web · Snow on the ground now comes from a measuring station close
  by or SLF's snow depth map instead of a weather model alone, every condition names its source, any
  limit can be set to never (type 0), a limit or pace that can't be saved says so instead of
  springing back, a tap on a slider no longer changes it, gusts never read below the wind, and the
  help page's headings stand out [ac_unit]
- 2026-12-20 · #88 · Android · Sheets scroll back up instead of closing, move the same way
  everywhere and always open at the same height; search results scroll clear of the keyboard, and
  the new tour's sheet shows its whole card
- 2026-12-18 · #88 · iOS, Android · Type your walking pace in Profile by tapping its value; on
  Android the pace is a slider now [speed]
- 2026-12-17 · #88 · iOS, Android, web · Where to go today and tomorrow: My Tours recommends up to
  five of your tours for any of the next 7 days, from weather, snow and avalanche danger, shows
  every tour's status in colour, and each tour's page has its conditions and the official reports;
  each recommendation has a score out of 100 in its status colour, explained under Profile → Help;
  in Profile you can set, on sliders or typed in, from when a day counts as mixed or poor for each
  activity; the app tour shows the way [partly_cloudy_day]

### `2026-12-free-days-drafts`

The in-app note for 1.7.0 (release pull request #98): what you're up for on a free day
[event_available], unsaved changes come back [history], one way to change the route [route], a
friendlier start [help].

- 2026-12-16 · web · With a mouse, the bin that deletes an inbox entry now appears inside the
  entry, in place of its unread dot, with its label inside the inbox; deleting with the keyboard
  keeps your place in the list.
- 2026-12-15 · iOS, Android, web · «How does planning work?» in the route step is shorter and
  friendlier, and suggests starting at a bus or train stop. [help]
- 2026-12-15 · iOS, Android, web · A tour's goal keeps its own name: renaming the tour no longer
  renames the summit, and moving the goal no longer renames the tour; on the web you can also type
  the goal's name. [landscape]
- 2026-12-15 · iOS, Android, web · One way to change a tour's route on the map: «Edit on the map»
  in the tour form opens the route step (no separate drawing any more); on the web, «Next day» in
  the route step is a row with its explanation, readable on small phones. [route]
- 2026-12-15 · #40 · iOS, Android, web · A tour, contact or profile you were editing comes back
  with your changes after the app or page closed before you saved, a route or track you were
  drawing on the map included. [history]
- 2026-12-15 · #38 · iOS, Android, web · «Later» on the name step and skipping the app tour at
  sign-in now hold on that device: they no longer come back at every start. [help]
- 2026-12-15 · #38 · iOS, Android, web · The app tour shows example contacts and an example tour
  while your lists are still empty. [help]
- 2026-12-15 · #34 · iOS, Android, web · On a day you mark as free, pick what you'd like to do
  (ski tour, hike, …); your friends see it with that day. [event_available]

### `2026-12-slope-avatars`

The in-app note for 1.6.0 (release pull request #93): slope classes [slope], profile picture
[mood], no deleting by accident [delete], easier to get started [help].

- 2026-12-14 · #91 · Android · A list scrolled down in a sheet (planning a tour, a tour's details)
  scrolls back up again instead of the sheet shrinking or closing; at larger text sizes the
  planning card shows its buttons without scrolling.
- 2026-12-14 · #91 · iOS, Android, web · Clearer for newcomers: the pace explains itself with an
  example time, planning a tour explains start, goal, end and the track the first time (and on
  request) [help], and feedback by email comes first, no GitHub account needed [mail].
- 2026-12-14 · #90 · iOS, Android, web · Profile picture: choose a photo or an emoji on your
  profile; your friends see it in their contacts and friend requests [mood].
- 2026-12-14 · #89 · iOS, Android, web · Deleting your account now asks you to type DELETE
  ("LÖSCHEN") before the button works, so it can't happen by accident [delete].
- 2026-12-14 · #87 · iOS, Android, web · Map layers: a new "Slope classes" ("Hangneigung") overlay,
  Swisstopo's slope classes over 30° as in White Risk, with its colours in the legend [slope];
  the layers are grouped into Base map, Routes and Terrain, and the chosen base map is remembered
  like the overlays [layers].

### Earlier

- `2026-11-map-first-planning` and earlier: see `RELEASE_NOTES`. The releases of this repository
  since then (the Android app among them) shipped without a new note.
