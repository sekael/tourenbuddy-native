# Design

## Context

The web presentation is the PWA's, ported (`port-pwa-web`): one `MapPage` owns the map and a single
overlay at a time (`OverlayName`), opened from the speed dial (`MapActionOverlay`). Contacts, Profile,
Inbox and Feedback are overlays: `AdaptiveOverlay` renders a bottom sheet under 600 px and a
dialog from 600 px. `/calendar` is its own page. Sign-in is the email-code page at `/`. Below the
presentation the web shares the stores with the native apps, the auth store's password actions
included.

## Goals / Non-Goals

Goals: the iOS app's features and navigation on the web, a modern look that keeps the app's
identity, no regression in any PWA flow, no native change.

Non-goals: dark mode (neither app has one), a rewrite of
`MapPage`'s overlay machine, new dependencies.

## Decisions

### D1 The map outlives the places

`/map`, `/contacts` and `/profile` are one `MapPage` instance. The web root layout renders `MapPage`
itself at a fixed position in its tree whenever the path is one of the three. The route files
render `null` on the web, so switching between these places never re-creates MapLibre. `/calendar`
unmounts it, as today. Alternative: one route with `?place=`. Rejected because the places need
their own addresses, as the app's tabs have.

### D2 The place is derived, and the overlay follows the address

Each overlay belongs to a place: `contacts` and `friend-requests` to Contacts; `profile`, `inbox`
and `feedback` to Profile; every other overlay, and none, to the Map. Two small effects in
`MapPage` keep the address and the overlay in step:

- the address is `/contacts` or `/profile` and the overlay isn't of that place: open the place's
  root overlay;
- the overlay's place differs from the address: `router.replace` to the overlay's place.

So closing Profile shows `/map`, a tour opened from a contact goes to the Map place (the app's
"Tours open on the Map tab"), and a bookmark of `/profile` opens Profile. The navigation bar is
plain links; it never talks to `MapPage`.

### D3 Places render as a panel, not as a sheet

`AdaptiveOverlay` reads a `PlaceSurface` context that `MapPage` provides around the overlays of
Contacts and Profile. Inside it, the overlay renders as a `PlacePanel`:

- under 600 px: full screen above the navigation bar, a title bar with back where the overlay has
  one, no grabber and no backdrop;
- from 600 px: a 400 px panel beside the rail, with the map visible to its right, and a close
  button that returns to the Map.

The provider resets the context for its children, so a dialog opened from within (delete account,
the contact form) stays a dialog. Inside a place, an overlay's close goes back to the place's root
(Inbox to Profile, Friend requests to Contacts). It does not go to the map.

### D4 One navigation bar, two shapes

`NavBar` (`features/shell/presentation/web/`) shows the same four links: a bottom bar under 600 px
with a pill indicator, and a 80 px rail from 600 px. Badges come from the stores the app's tabs
read: pending incoming friend requests on Contacts and inbox attention on Profile. It sets
`--nav-inset-bottom` / `--nav-inset-left`, so the map controls, the attribution and the place panel
keep clear of it. On a phone it hides while the map is in a task: picking a point, the route step,
drawing, tour creation, framing an offline region. The app's sheet then covers the tab bar, and
the map row hides as well. On a phone it also gives way while any map sheet is open (tour, tours
list, trail, map sheet, search), as the app's sheets cover the tab bar: the fixed map page is its
own stacking context, so its sheets cannot rise above the bar, and the bar slides away instead.

The calendar's way back to the map goes (the bar and the rail lead there). Its Planned / Seasons
switch becomes the app's segmented control under the header.

### D5 The map row replaces the speed dial

`MapActionOverlay` loses the speed dial and the legend button and keeps the compass. The bottom row
becomes: search (round glass button), the existing `TourActionBar` capsule, and the map button
(round glass button). The map button opens a `map-sheet` overlay: the base maps and overlays as
previews (the existing `MapLayersPanel` content), then "Legende" and "Offline-Karten" rows. Offline
maps open the existing offline overlay with a back button to the map sheet. The legend opens its
own overlay with a back button. The search button opens a `place-search` overlay. It reuses
`useLocationSearch` and `LocationSearchResults`, and a pick flies the map to the place (zoom 14,
or its bounds) and closes the search, without a marker.

### D6 Sign-in pages from the app's flow, the web's look

`/` becomes the start page: hero, title, the app's subtitle, "Anmelden" and "Konto erstellen". New
`/auth/sign-in` takes email and password (`autocomplete="username"` / `current-password`), signs
in with the password, and offers "Ohne Passwort anmelden", which sends the code and goes to the
existing `/auth/verify-otp`. New `/auth/sign-up` takes email and a new password
(`new-password`, at least 8 characters) and uses the store's `signUp`. The store keeps the
password in memory and sets it after `verifyOtp`, as on iOS. The copy is the app's catalog
(`auth.start.*`, `auth.signIn.*`, `auth.signUp.*`, `auth.password.*`), and the errors are the
app's `auth-errors` mapping. Profile gets a "Passwort festlegen" row that opens a dialog with the
store's `setPassword` / `sendPasswordCode`. `webRedirect` learns the two new signed-out paths.

### D6b Passkeys through the browser

`features/auth/data/passkeys.web.ts` mirrors `passkeys.ts` with `navigator.credentials` in place of
`react-native-passkey`: the server's options (WebAuthn JSON) decoded to `ArrayBuffer`s, the answer
encoded back to base64url, the same `PasskeyError` reasons (`NotAllowedError` → cancelled or no
credentials, `InvalidStateError` → exists). `passkeysSupported` is true only where
`PublicKeyCredential` exists and the page's host is `tourenbuddy.ch` or below it, since the
browser refuses the relying party anywhere else. Then the sign-in page shows "Mit Passkey
anmelden" and Profile a "Passkeys" row with a dialog (list, add, delete after a confirmation).
Unknown credentials are reported with `PublicKeyCredential.signalUnknownCredential` where it
exists. No backend change: `rp_origins` already lists `https://tourenbuddy.ch`.

### D7 Undo in the route step

`RoutePlanner` keeps its points in the existing `useHistory` hook (`tours/presentation`, React
only), the same one drawing uses. Undo and redo sit next to Done and are disabled while a leg is
routing. Gestures are unchanged.

### D8 The look, in tokens first

Most of the refresh is in `tokens.css` and `global.css`, so every ported component follows:

- a glass family (`--glass-surface`, `--glass-border`, `--glass-blur`, `--glass-shadow`) for
  the floating controls, the bars and the place panel;
- rounder overlay corners;
- softer, more even shadows;
- a calmer background (`--color-surface`);
- grouped inset lists (`.list-group`) for Profile and Contacts;
- a visible focus ring;
- hover states behind `(hover: hover)`.

The brand blue, the activity colours, the icons and the copy stay. Reduce Motion keeps working
through the motion tokens.

### D9 The guided tour follows

`stageTourSurface` replaces "open the menu, spotlight the item" with "spotlight the navigation
item, then go to the place". Map layers and offline maps are spotlighted in the map sheet, and the
inbox on Profile's row. The `data-tour` anchors move with their controls.

### D10 Desktop refresher (owner, 2026-11-30)

After the first desktop check the owner asked for four things:

- **Today in the calendar** loses its outline, which the grid's rounded corner clipped. A light
  tint and the day's number in a filled badge mark it instead, on the grid and in the phone's list.
- **The rail floats.** A glass column inside the window's edge (`--nav-rail-margin`), the app's
  icon on top, the selected place as a tile filled with the brand gradient, Profile at the foot.
  The phone's bar is unchanged.
- **One group on the map from 600 px.** `MapActionOverlay` owns the row and takes the capsule as
  its child: on a phone a grid with the round buttons at the edges, as before; wider, the three
  sit together in the middle of the map's free area. The compass moves to the corner there.
- **Less grey.** Neutrals tinted toward the brand blue (`--mist-*`), a soft blue wash behind the
  calendar, lighter grid lines, and `--gradient-primary` for "you are here" marks (selected place,
  today). Buttons keep the solid brand blue.

Then, on his review of it:

- **"Verfügbarkeit angeben" sits in the calendar's header on a desktop**, beside the help button;
  the floating button over the grid stays on the phone.
- **The rail breathes:** 88 px wide, 72 px tiles.
- **The map sheet's icons:** each overlay's chip keeps its own colour (white glyph, white ring) on
  the sheet's light surface and sits inside the preview's rounded corner; the Legend and Offline
  rows show plain blue glyphs, as Profile's rows do.
- **The Worker URL loses a trailing slash** (`env.ts`). The preview's secret had one, so the app
  called `//calendar/sync`, which the Worker routes to its email hook, without CORS headers:
  calendar sync, account deletion and the feed address all broke. No Worker change.
- **Map tasks sit beside the rail:** the route planner and its search, the track-draw panel and the
  offline sync chip start past `--nav-inset-left`, not at the window's edge.
- **On the phone, "Verfügbarkeit angeben" gets its own row below the day list**, apart from the
  list's card instead of floating over its last day.
- **The route step leaves the map the screen on a phone** (about a third, from more than half).
  Start, goal and end sit side by side on the app's segmented track, the next step's words below
  with the one action the point at hand offers (skip, round trip or remove); the trail layers and
  the follow switch fold behind an options button beside "Next day" and Continue, and show on a
  desktop. Drawing follows the same frame: close, the title, undo and redo on top (the app's edit
  actions); the layers behind the options button; "To start" beside Done. The sheet's grip and its
  pull to fold go.
- **My Tours loses its calendar button:** the bar and the rail reach the calendar. The guided
  tour's last step points at Calendar in the navigation instead.
- **The map group stays put** when Contacts or Profile opens: it is centred on the map beside the
  rail, and moves only when the panel would cover it, then to 12 px beside the panel (two growing
  spacers, the left one at least the panel's width). Map labels under the group are accepted.

## Risks / Trade-offs

- `MapPage` is 1 800 lines of ported state. D2 adds two effects and no new state machine, and the
  tests cover the address and overlay loop. Risk: a loop between the two effects. Mitigation: each
  effect acts only when the two disagree.
- Global look changes reach every ported screen. The persona review covers each place at 390 and
  1280 px.
- Native routes move into `src/routes/` (contacts, profile, sign-in, sign-up) as pure moves.
  `test/app/platform-routes.test.ts` and the existing native tests check them.
