# Tasks

## 1. Build permissions (native change)

- [ ] 1.1 Add `NSLocationWhenInUseUsageDescription` to `app.config.ts` `infoPlist` and to `assets/locales/ios/en.json` / `de.json` ("Shows where you are on the map; your position stays on this iPhone."), add it to `permissions.json` → `ios`; verify `npx expo config --type introspect` lists the key in both locales
- [ ] 1.2 Take `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` off `blockedPermissions`, add `android.permission.ACCESS_BACKGROUND_LOCATION` to it, add the two to `permissions.json` → `android`, and update the comment there; verify `node scripts/check-permissions.js` against a prebuilt Android manifest passes

## 2. State and native button

- [ ] 2.1 Map store: `myLocation: 'off' | 'locating' | 'on'` with `setMyLocation`, not persisted; sign-out resets it in `session-stores.ts`; verify a store test that sign-out turns `'on'` to `'off'` and `restoreOverlays` leaves it alone
- [ ] 2.2 Register `location_searching` in `core/adaptive/icons.ts` (Material Symbols SVG); verify the icon registry test passes
- [ ] 2.3 A `useMyLocation()` hook in `features/map/presentation/`: press while off → `LocationManager.requestPermissions()`, `'locating'`, first fix through a listener → `flyTo(fix, max(zoom, 14))` and `'on'`; press while locating or on → remove the listener, `'off'`; no fix in 15 s → `'off'` and the "not found" alert; refusal → `'off'` and the alert with "Settings" (`Linking.openSettings()`); back to the foreground while on → re-check access. Verify tests with `LocationManager` mocked: grant, refuse, timeout (fake timers), cancel while locating, second press clears, foreground re-check
- [ ] 2.4 `TourMap` mounts `NativeUserLocation` while `myLocation === 'on'`; add `NativeUserLocation` to `test/support/fake-maplibre.tsx`; verify a map-screen test finds it only while on
- [ ] 2.5 `map-screen.tsx`: a `GlassToggle` at the right edge right above the map-layers button, browse mode only, label "My location" / VoiceOver state and hint; verify a navigation test presses it (on, off), and that it is absent in draw mode
- [ ] 2.6 Strings `map.location.*` (label, hint, locating, noAccess title/body/settings, notFound) in `en.json` and `de-CH.json`; verify `npm run typecheck` (keys typed against `en.json`)

## 3. Web and desktop

- [ ] 3.1 A round glass locate button under the compass in `MapPage`'s top-right stack (`features/map/presentation/web/`), same states and labels from the web namespace (`src/locales/web/*.json`); verify a `*.test.web.tsx` presses it on and off
- [ ] 3.2 `navigator.geolocation.watchPosition` with the 15 s first-fix timeout, `clearWatch` on the second press and on unmount; first fix flies with `moveCalmly` at `max(zoom, 14)`; `PERMISSION_DENIED` / `TIMEOUT` / `POSITION_UNAVAILABLE` through the page's snackbar; verify web tests with a mocked `navigator.geolocation` for each case
- [ ] 3.3 Position layers in `tourenbuddy-map.web.tsx`: a GeoJSON source with the accuracy polygon and the dot, re-added on every `style.load`, above the base map and below the tour markers; verify a web test that a base-map switch keeps the dot

## 4. Docs and integration

- [ ] 4.1 AGENTS.md "Stack → UI": name the location control beside the controls row; verify the paragraph matches what ships
- [ ] 4.2 `npm run check` passes; the owner rebuilds (`.review-kit/review-up.sh --build`) and checks in the Simulator: `sim location lat=46.5586 lon=7.8350`, first press → prompt → dot at Lauterbrunnen and a flight there, second press clears, refusal → message with Settings; and on the iPhone 15 outdoors: the dot follows a short walk; on desktop Chrome: allow, block, and the button on and off

## Workflow follow-up

- Owner approves this proposal before implementation; implementation lands in its own pull request (`feat/<issue>-user-location`).
- New TestFlight build (native change); archive the change after merge.
