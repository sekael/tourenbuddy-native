# Tasks

## 1. Routes and places

- [x] 1.1 Move the native bodies of `app/(tabs)/contacts.tsx`, `profile.tsx`, `app/auth/sign-in.tsx`
      and `sign-up.tsx` into `src/routes/` unchanged, the app files re-exporting them; add `.web.tsx`
      variants
- [x] 1.2 `webRedirect`: `/contacts` and `/profile` as pages, `/auth/sign-in` and `/auth/sign-up`
      as signed-out pages; tests
- [x] 1.3 Root web layout renders one `MapPage` for `/map`, `/contacts` and `/profile` (D1)

## 2. Navigation

- [x] 2.1 `NavBar` (bottom bar under 600 px, rail from 600 px), badges, insets, hidden during map
      tasks on phones (D4); tests
- [x] 2.2 `MapPage` place sync (D2) and `PlaceSurface` / `PlacePanel` (D3); inbox, feedback and
      friend requests return to their place; tests
- [x] 2.3 Profile holds Inbox and Feedback rows; calendar page drops its way back to the map

## 3. Map

- [x] 3.1 Map row: search, capsule, map button; speed dial and legend button removed (D5)
- [x] 3.2 Map sheet: base maps and overlays, legend, offline maps (with their way back)
- [x] 3.3 Place search overlay: results, flies the map, no marker; tests
- [x] 3.4 Undo and redo in the route step (D7); tests

## 4. Sign-in

- [x] 4.1 Start page, sign-in with password and code, account creation (D6); tests
- [x] 4.2 "Passwort festlegen" in Profile; tests
- [x] 4.3 Passkeys on the web (D6b): `passkeys.web.ts`, sign-in action, Profile dialog; tests

## 5. Look

- [x] 5.1 Tokens and global styles (D8)
- [x] 5.2 Glass controls, bars, panel; grouped lists in Profile and Contacts; focus and hover
- [x] 5.3 Guided tour re-anchored (D9)

## 6. Done

- [x] 6.1 Locales (en, de-CH) for every new label
- [x] 6.2 `npm run check`; persona review on the web (390 and 1280 px)
- [x] 6.3 Owner checks in Safari on the iPhone and in Chrome on Android
