## REMOVED Requirements

### Requirement: The web app is the PWA

**Reason**: The owner wants the web on par with the iOS app and in a fresh look (2026-11-29); the
web no longer mirrors PWA release 0.54.0 screen by screen.
**Migration**: "The web app is TourenBuddy on the web" below.

### Requirement: The PWA's addresses

**Reason**: The web gains the app's places and sign-in pages.
**Migration**: "The web's addresses" below, a superset.

## ADDED Requirements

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
