# web-app Specification

## Purpose
TBD - created by archiving change port-pwa-web. Update Purpose after archive.

## Requirements

### Requirement: The PWA's gates

A signed-out user SHALL be sent to `/`; a signed-in user whose accepted terms are not in force to
`/accept-terms`, before any other page; a signed-in user on `/` to `/map`; a user without first and
last name to `/onboarding`, unless they skipped it this session or the profile is unknown because
the app is offline or the session unverified.

#### Scenario: Signed out

- **WHEN** a signed-out user opens `/map`
- **THEN** the sign-in page shows at `/`

#### Scenario: New terms

- **WHEN** a signed-in user whose accepted version is no longer in force opens `/map`
- **THEN** the terms page shows at `/accept-terms`, and accepting opens the map

#### Scenario: Offline with nothing cached

- **WHEN** a signed-in user starts the web app offline with no cached profile
- **THEN** the map shows instead of onboarding

### Requirement: A service worker as in the PWA

The web app SHALL ship a service worker that precaches the app shell, serves it for every in-app
navigation so each page cold-starts offline, caches map tiles, GPX files and the ski-route data as
the PWA does, and serves downloaded offline regions offline-first. Navigation to the public pages
(legal pages, account deletion, the association file, the app configuration) SHALL never be
answered by the app shell.

#### Scenario: Cold start offline

- **WHEN** an installed user opens the app in airplane mode
- **THEN** the map page loads with cached tiles and data

#### Scenario: Legal page under the worker

- **WHEN** an installed user opens `/privacy`
- **THEN** the public privacy page shows, not the app

### Requirement: Installable, with an update prompt

The web app SHALL ship a web manifest (`TourenBuddy`, standalone, start URL `/`, 192 and 512 px
icons). A new service worker SHALL take over only after the user accepts the update prompt.
Unlike the PWA, the web app SHALL show no install banner, neither its own nor the browser's:
installing stays in the browser's menu.

#### Scenario: New release

- **WHEN** a new version is deployed while the app is open
- **THEN** the update prompt appears, and the new version loads only after the user accepts it

#### Scenario: Browser offers installation

- **WHEN** Chrome on Android finds the app installable during the guided tour
- **THEN** no install banner covers the app; the browser's menu still offers to install it

### Requirement: Web Push as in the PWA

The web app SHALL subscribe the browser to Web Push with the VAPID public key when the user enables
push and the browser grants permission, show each push as a system notification, and on a click
focus an open app window or open one at the notification's address.

#### Scenario: Click with the app open

- **WHEN** the user clicks a friend-request push while the app is open in a tab
- **THEN** that tab comes to the front at the entry's target

### Requirement: Offline data on the web

On the web the system SHALL keep the same per-user offline copy as on iOS and Android in the
browser's storage, hydrate loads from it, queue writes made offline and replay them when reachable,
and delete a user's data on sign-out.

#### Scenario: Edit offline

- **WHEN** a user edits a tour while offline and the connection returns
- **THEN** the edit is saved once, and the pending indicator clears

#### Scenario: Another user signs in

- **WHEN** user A signs out and user B signs in in the same browser
- **THEN** none of A's data or queued writes appear for or are sent as B

### Requirement: Switching from the PWA is invisible

Served on the PWA's origin, the web app SHALL keep what the PWA stored in that browser: the session,
the language, the pace and other settings, the installed app, the push subscription and downloaded
offline regions.

#### Scenario: First open after the switch

- **WHEN** a user who used the installed PWA opens the app after the web app replaced it on the
  same origin and accepts the update prompt
- **THEN** they are still signed in, in their language, with their offline regions and push working

### Requirement: The web app is TourenBuddy on the web

On the web the app SHALL offer the features of the iOS app, keep the PWA's flows, addresses, copy
and platform features (offline data, service worker, update prompt, Web Push), and SHALL look like a
modern web app that a long-time user recognises at once: the brand blue, the Swisstopo map, the
icons and the wording stay; floating controls and bars are translucent frosted glass over the map;
surfaces are calm, corners round, shadows soft; lists are grouped; hover and keyboard focus are
visible on a desktop; motion is smooth and travels not at all under Reduce Motion. Passkeys SHALL
stay on iOS. iOS and Android SHALL be unaffected.

#### Scenario: A long-time user opens the new web app

- **WHEN** a user who knows the PWA signs in on a phone
- **THEN** they find their tours on the map, the capsule "Meine Touren | Tour hinzufügen" where it
  was, and the four places in a bar at the bottom, in the colours and words they know

#### Scenario: Same features as on the iPhone

- **WHEN** a user who also has the iOS app looks for a place search, the map sheet with previews,
  password sign-in or undo in the route step on the web
- **THEN** each is there and works as in the app

#### Scenario: Desktop window

- **WHEN** the web app runs in a 1280 px window
- **THEN** it shows a navigation rail at the left, the map filling the rest, and Contacts and
  Profile in a panel beside the map, not a stretched phone

#### Scenario: Native unchanged

- **WHEN** the iOS app is built from the same commit
- **THEN** it looks and behaves as before

### Requirement: The web's addresses

The web app SHALL answer `/` (start page), `/auth/sign-in`, `/auth/sign-up`, `/auth/verify-otp`,
`/onboarding`, `/map`, `/calendar`, `/contacts`, `/profile` and
`/friends/<friendship id>/backfill-collisions`; `/?notification=<id>` SHALL open the inbox entry's
target and mark it read. The terms gate SHALL be at `/accept-terms`. Any other address SHALL lead
to `/map` when signed in and `/` otherwise. Signed in, the start and sign-in addresses SHALL lead to
`/map`.

#### Scenario: Bookmark of Profile

- **WHEN** a signed-in user opens `/profile`
- **THEN** Profile shows, marked in the navigation, with the map beneath it

#### Scenario: Notification link

- **WHEN** a signed-in user opens `/?notification=<id>` from a push or an email
- **THEN** the entry's target opens and the entry is marked read

#### Scenario: Signed in at the start page

- **WHEN** a signed-in user opens `/auth/sign-in`
- **THEN** the map shows at `/map`
