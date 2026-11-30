# Design

## Context

- Native map: `features/map/presentation/map-screen.tsx` renders `TourMap` (`tour-map.tsx`, MapLibre
  React Native 11.5) and, while browsing, one row of glass controls in the thumb zone (search, the
  "My Tours | +" capsule, map layers) with the map credit floating at the left edge just above it.
  Camera requests go through the map store (`requestCamera`), which the screen flies with the
  map's calm flight and the sheet's padding; the map reports where it settled (`setView`).
- MapLibre React Native ships what this needs: `LocationManager.requestPermissions()` (iOS
  `requestWhenInUseAuthorization`, resolving only after the user answered; Android
  `ACCESS_FINE_LOCATION` + `ACCESS_COARSE_LOCATION` via `PermissionsAndroid`),
  `LocationManager.addListener/removeListener` for fixes, and `NativeUserLocation`, the system's
  puck, which can only be tinted. Two quirks: a new listener is handed the last fix the manager saw (maybe
  long ago), and iOS reports a fix's time in seconds, Android in milliseconds.
- Web app: the PWA port's `MapPage` (`features/map/presentation/web/map-page.web.tsx`) over
  `tourenbuddy-map.web.tsx` (maplibre-gl), its controls in one column at the bottom right
  (`map-action-overlay.web.tsx`: the compass when turned, the menu trigger), calm flights in
  `frame-tour.web.ts` (`moveCalmly`) and messages through the page's notice snackbar.
- `app.config.ts` blocks `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` today (MapLibre's
  manifest declares both), and `scripts/check-permissions.js` compares release builds with
  `permissions.json`.

## Goals / Non-Goals

**Goals:**
- One behavior on every platform: `off → locating → on`; while on, a press flies back to the dot
  when the map is away from it, else clears it (owner, 2026-11-30).
- No new dependency; a dot that reads as "you" on snow and paper-white maps, never as a tour.

**Non-Goals:**
- Following the position with the camera, heading or compass mode, background location.
- Using the position elsewhere (sorting tours by distance, "near me" search, recording a track).
- The RN-web `tour-map.web.tsx` (not routed: web users get `MapPage`).

## Decisions

1. **MapLibre's location module, not `expo-location`.** It already sits in the native build and does
   permission, fixes and the puck; `expo-location` would add a dependency, a config plugin and a
   second location manager. MapLibre can't tell "services off" from a slow fix, so the 15 s message
   names location services (spec "No position, a plain message").
2. **The dot as map layers (`MyLocationDot`), drawn while "on"**, as a child of `TourMap`, in
   every mode (the dot stays while planning or drawing; only the button hides): one GeoJSON point
   from the store's `myPosition` with four circle layers, as the web draws it: the accuracy in true
   metres (`myAccuracy`, an exponential zoom interpolation, exact), a faint halo so it never reads
   as a tour's marker, a soft shadow, and the app's blue dot in a white ring. Not
   `NativeUserLocation`: the system's puck can only be tinted, and its thin white ring vanished on
   the light topo map (review round 1). A fix moves the dot about once a second, without animation:
   a walker moves well under a point per fix at zoom 15.
3. **A controller module, not a hook** (`features/map/presentation/my-location.ts`):
   `pressMyLocation()` and `clearMyLocation()` over the map store's `myLocation: 'off' | 'locating'
   | 'on'` and `myPosition`, never persisted. A press counter drops late answers of a cancelled
   press (a permission prompt answered after a second press). The first fix must be at most 10 s
   older than the moment access was granted, so the manager's replay of an old fix never flies the
   map to where the user was an hour ago. The map screen clears it when it unmounts, which sign-out
   does: the next account never inherits the dot, and `session-stores.ts` (shared with the web
   bundle) stays free of MapLibre.
4. **"On the dot" in screen points:** `pointsApart(position, center, zoom)` (`domain/camera-flight.ts`,
   Web Mercator with 512-point tiles, as both map libraries) within 44 pt, a fingertip. Covers a pan,
   a pinch out of view, and walking off the middle; a flight to the dot always ends on it.
5. **Placement: a round glass toggle at the right edge, right above the map-layers button**
   (`GlassRoundToggle`, `core/adaptive/map-controls*.tsx`): clear glass with a blue glyph while off
   or away from the dot, the app's blue glass with a white glyph while the map is on it (the next
   press hides it), a spinner while finding the position. Icons `location_searching` (no position)
   and `my_location` (shown). VoiceOver: label "My location", value off / finding / shown, hint
   what the press does. Browse mode only, as the row. Alternative: a fourth control in the row
   (squeezes the capsule's words at large text sizes).
6. **Flight: the store's camera request at `max(zoom, 14)`** through the map's calm flight with the
   sheet's padding (Reduce Motion jumps, as "Calm camera flights" requires).
7. **Web: our own button, dot and layer, not maplibre-gl's `GeolocateControl`** (its second press
   re-centres or turns tracking off by its own rules, and its look isn't the app's). A
   `useMyLocation(map, notify)` hook (`web/use-my-location.web.ts`), state local to the map page
   (leaving it stops listening): `navigator.geolocation.watchPosition` with high accuracy, our own
   15 s timer for the first fix, `clearWatch` on clear and unmount. The dot is a DOM marker (blue,
   white ring, a soft halo breathing out, still under reduced motion), so a base map switch never
   drops it; the accuracy is a fill layer below the tour markers, re-added on `style.load`. The
   button sits in the bottom-right control column right above the menu trigger, hidden while the
   menu is open and wherever the column hides (picking a point, drawing). Messages through the
   page's notice snackbar.
8. **Messages:** native `Alert` with "Open Settings" (`Linking.openSettings()`) for no access, a
   plain one for no fix; web: the snackbar (blocked for this site, not found, unsupported browser).
9. **Permissions in the build:** iOS `NSLocationWhenInUseUsageDescription` in `infoPlist` and both
   `assets/locales/ios/*.json`; Android: drop the two from `blockedPermissions`, block
   `ACCESS_BACKGROUND_LOCATION`, add both to `permissions.json`. A native change: rebuild.

## Risks / Trade-offs

- [Access revoked in Settings while the dot shows] → no more fixes: the dot stays at the last one
  and the button says "shown" until the next press clears it. Not worth a foreground re-check (Android's would
  prompt again).
- [Android 12+ "Approximate" only] → MapLibre's `requestPermissions` wants fine and coarse both, so
  approximate-only reads as no access. Android isn't prioritized; revisit with the Android release.
- [The simulator has no real GPS] → the bridge's `sim location` sets one; the owner checks on the
  iPhone 15 outdoors once.
- [A busy JS thread delays a fix] → the dot and the flight follow when JS runs.
- [App Store privacy answers] → location is used on the device only and never collected: the
  nutrition label stays "Data Not Collected" for location; `docs/publishing.md` lists the reviewed
  permissions.
