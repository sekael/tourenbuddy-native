# Proposal

## Why

The web app is the Vue PWA ported line by line (`port-pwa-web`): same pages, same speed-dial menu,
same email-code-only sign-in. Since then the iOS app has moved on. It has four places in a tab bar,
one row of map controls in the thumb zone, a place search, a map sheet with previews, sign-in with
a password, and undo in the route step. Android users still run the web app, and so does everyone
at a desk. The owner wants the web to catch up (2026-11-29): **the same features as the iOS app,
with a fresh look that reads as a modern web app**, while it still looks and behaves like the
TourenBuddy that long-time users know. This is the "polish" that `port-pwa-web` put off (#346 D8,
D19).

The iOS and Android apps do not change: not their behaviour, their look or their feel.

## What Changes

- **Four places, as in the app.** Map, Calendar, Contacts and Profile in a navigation bar: at the
  bottom on a phone and as a rail on the left from 600 px. The selected place is marked. Contacts
  shows a badge with pending friend requests, Profile one with the inbox entries that need
  attention, as the app's tabs do. Contacts and Profile become places with their own addresses
  (`/contacts`, `/profile`). On a phone they fill the screen above the bar. On a wider window they
  sit in the panel beside the map. Inbox and feedback move into Profile, as in the app. The
  speed-dial menu goes.
- **The app's map controls.** One row at the bottom of the map: a search button, the "Meine Touren
  | Tour hinzufügen" capsule, and a map button. The search finds places, huts and stops and flies
  the map there without setting a marker. The map button opens the map sheet: base maps and
  overlays as previews, the legend, and the offline maps. The separate legend button goes, and the
  compass stays.
- **Sign-in as in the app.** A start page with "Anmelden" and "Konto erstellen". Sign-in takes
  email and password and works with the browser's password manager. "Ohne Passwort anmelden" sends
  the email code, the flow web users know. Creating an account sends the code first and sets the
  password after it, so it never reveals whether an address has an account. Profile gets
  "Passwort festlegen".
- **Passkeys on the web (owner, 2026-11-29, reversing 2026-11-08's iOS-only).** On
  `tourenbuddy.ch` the sign-in page offers "Mit Passkey anmelden", and Profile lists, adds and
  deletes passkeys, through the browser's own passkey dialog. The relying party stays
  `tourenbuddy.ch`, so a passkey made on the iPhone also signs in on the web. Where WebAuthn can't
  work for that domain (localhost, pull-request previews, an old browser), nothing passkey-related
  shows.
- **Undo and redo in the route step**, as in the app, next to the existing buttons (owner,
  2026-11-29). The web keeps its pointer gestures and tap-to-remove (`track-drawing`, 2026-11-28).
- **A fresh look, the same app.** The app's brand blue, the Swisstopo map, the icons, the copy and
  every flow stay. What changes is how it looks:
  - floating controls and bars become translucent frosted glass over the map, as in the iOS app;
  - surfaces are calmer, corners rounder, shadows softer and more even;
  - lists in Profile and Contacts are grouped, inset cards with clear rows;
  - headings are tighter and the type has a clear hierarchy;
  - on a desktop, rows and buttons react to hover and the keyboard focus is clearly visible;
  - the motion is smooth, and with Reduce Motion nothing travels.
- **The guided tour follows the new controls.** Its steps point at the navigation bar, the map
  button and Profile's rows instead of the speed dial.

Unchanged: the addresses the PWA had (`/`, `/map`, `/calendar`, `/auth/verify-otp`, …), offline
data and the outbox, the service worker, the update prompt, Web Push, the backend, every tour,
contact and calendar flow, and both languages. Every new label also exists in Swiss German.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-app`: "The web app is the PWA" becomes "the web app is TourenBuddy on the web". It has the
  iOS app's features, keeps the PWA's flows, addresses and platform features, and gets a refreshed
  design. New addresses `/contacts`, `/profile`, `/auth/sign-in`, `/auth/sign-up`.
- `app-navigation`: the four places on the web as well, as a bottom bar or a rail. The speed-dial
  menu is retired on the web.
- `speed-dial-icon-transition`: Android only.
- `map-integration`: the place search and the one-row map controls with the map sheet on the web.
- `auth`: password sign-in, account creation and "Passwort festlegen" on the web; passkeys on the
  web on `tourenbuddy.ch`.
- `track-drawing`: undo and redo in the web route step.
- `onboarding-tour`: the web tour's steps point at the new navigation.

## Impact

- **Web only:** new `*.web.tsx` files and CSS Modules in `src/core/web/`,
  `src/features/shell/presentation/web/`, `src/features/auth/presentation/web/` and
  `src/features/map/presentation/web/`. `map-page.web.tsx`, `map-action-overlay.web.tsx`,
  `route-planner.web.tsx`, `user-profile-sheet.web.tsx` and the web theme (`tokens.css`,
  `global.css`) change.
- **Routes:** `src/app/(tabs)/contacts.tsx` and `profile.tsx` become re-exports of
  `src/routes/(tabs)/…` with a `.web.tsx` beside them, the same pattern as `calendar`. The native
  screens move unchanged. New `src/app/auth/sign-in.tsx` and `sign-up.tsx` routes get web variants
  the same way.
- **Native:** no behaviour, look or feel change. The only native diff is the move of two route
  bodies into `src/routes/`, with identical code.
- **No backend, schema, Worker or dependency changes.** The password actions are the auth store's
  existing ones.
- **i18n:** a few new web labels (navigation, search, map sheet, start page), in English and Swiss
  German. Sign-in copy reuses the app's catalog.
- **Tests:** web tests for the navigation, the place sync, the auth pages, the search, the map sheet
  and undo in the route step. `npm run check` stays green.

## Decisions (owner, 2026-11-29)

1. Approved as proposed, the route moves included.
2. **Passkeys on the web:** yes, on `tourenbuddy.ch` (WebAuthn, same relying party). Verifiable
   only in production; locally the passkey actions stay hidden.
3. **Undo and redo in the web route step:** yes, gestures unchanged.
4. The persona review judges the web alone, without the iOS simulator.
