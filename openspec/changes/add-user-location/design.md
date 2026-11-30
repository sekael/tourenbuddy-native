# Design

## Context

- Native map: `features/map/presentation/map-screen.tsx` renders `TourMap` (`tour-map.tsx`, MapLibre
  React Native 11.5) and, while browsing, one row of glass controls in the thumb zone (search, the
  "My Tours | +" capsule, map layers) with the map credit floating at the left edge just above it.
  `GlassToggle` (`core/adaptive/map-controls*.tsx`) is the round glass control with an on/off state,
  already used for the trail overlays while planning.
- MapLibre React Native ships what this needs: `LocationManager.requestPermissions()` (iOS
  `requestWhenInUseAuthorization`, resolving only after the user answered; Android
  `ACCESS_FINE_LOCATION` + `ACCESS_COARSE_LOCATION` via `PermissionsAndroid`),
  `LocationManager.addListener/removeListener` for fixes, and `NativeUserLocation`, the native puck
  with its accuracy circle.
- Web app: the PWA port's `MapPage` (`features/map/presentation/web/map-page.web.tsx`) over
  `tourenbuddy-map.web.tsx` (maplibre-gl), with the compass at the top right, calm flights in
  `frame-tour.web.ts` (`moveCalmly`) and messages through `useSnackbar` / `ErrorSnackbar`.
- `app.config.ts` blocks `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` today, and
  `scripts/check-permissions.js` compares release builds with `permissions.json`.

## Goals / Non-Goals

**Goals:**
- One state machine for the button, shared by native and web: `off → locating → on → off`.
- No new dependency; the native puck, so the dot moves smoothly without JS work per fix.

**Non-Goals:**
- Following the position with the camera, heading or compass mode, background location.
- Using the position elsewhere (sorting tours by distance, "near me" search, recording a track).
- The RN-web `tour-map.web.tsx` (not routed: web users get `MapPage`).

## Decisions

1. **MapLibre's location module, not `expo-location`.** It already sits in the native build and does
   permission, fixes and the puck; `expo-location` would add a dependency, a config plugin and a
   second location manager. Alternative kept in reserve: `expo-location` if telling "services off"
   from "refused" ever matters (MapLibre doesn't expose it, so one message covers both: spec
   "No position, a plain message").
2. **`NativeUserLocation` (native puck), mounted only while "on".** The JS `UserLocation` draws through
   layers and re-renders per fix; the native one animates itself. Unmounting it stops MapLibre's
   location updates, which is the spec's "stop listening". The first fix comes from a
   `LocationManager` listener, removed after it flies the map (or on a second press, or after 15 s).
3. **State in the map store, session only.** `myLocation: 'off' | 'locating' | 'on'` beside
   `overlays`, never persisted (`restoreOverlays` leaves it alone). The map store has no sign-out
   reset today, so sign-out sets it back to `'off'` with the other session stores
   (`features/shell/presentation/session-stores.ts`): the next account never inherits the dot. The domain stays out of it: no use case, the position is presentation state.
4. **Placement: a `GlassToggle` at the right edge, right above the map-layers button.** It mirrors
   the credit at the left, stays in the thumb zone, and leaves the row's three controls as they are.
   Shown only in `mode === 'browse'`, as the row. Icons from the registry: `location_searching` off,
   `my_location` on (and while locating, with the label saying it's locating for VoiceOver).
   Alternative: a fourth control in the row (squeezes the capsule's words at large text sizes).
5. **Flight: `flyTo(position, Math.max(currentZoom, 14))`** through the map's existing calm flight
   (Reduce Motion jumps, as "Calm camera flights" already requires).
6. **Web: our own button and layers, not maplibre-gl's `GeolocateControl`.** Its second press
   re-centres once the map was panned instead of clearing, and its look isn't the app's glass. A
   round glass button in the top-right stack under the compass, `navigator.geolocation.watchPosition`
   (with a 15 s timeout on the first fix), and a GeoJSON source with an accuracy polygon and a dot
   circle, re-added on every `style.load` as the app's other layers are. Errors through the page's
   snackbar.
7. **Messages:** native `showAlert` with "Settings" (`Linking.openSettings()`) for no access; web: the
   snackbar ("allow location for this site in the browser" for `PERMISSION_DENIED`). Strings in
   `en.json` / `de-CH.json` and the web namespace.
8. **Permissions in the build:** iOS `NSLocationWhenInUseUsageDescription` in `infoPlist` and both
   `assets/locales/ios/*.json`; Android: drop the two from `blockedPermissions`, keep
   `ACCESS_BACKGROUND_LOCATION` blocked, add both to `permissions.json`. A native change: rebuild.

## Risks / Trade-offs

- [The puck and our "on" state disagree if MapLibre loses authorization while "on" (user revokes in
  Settings)] → on returning to the foreground, re-check with `requestPermissions()` (it resolves at
  once when already decided) and turn "off" with the message when access is gone.
- [The simulator has no real GPS] → the bridge's `sim location` sets one; the owner checks on the
  iPhone 15 outdoors once.
- [Android permission dialog only on Android 6+] → API 36 target, always the runtime dialog.
- [A busy JS thread delays the first-fix flight] → the puck still appears natively; the flight
  follows when JS runs.
