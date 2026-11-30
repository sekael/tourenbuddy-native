# Tasks

## 1. Build permissions (native change)

- [x] 1.1 Add `NSLocationWhenInUseUsageDescription` to `app.config.ts` `infoPlist` and to `assets/locales/ios/en.json` / `de.json`, add it to `permissions.json` → `ios`; verify `npx expo config --type introspect` lists the key and the built app's `InfoPlist.strings` carry both languages
- [ ] 1.2 Take `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` off `blockedPermissions`, add `android.permission.ACCESS_BACKGROUND_LOCATION` to it, add the two to `permissions.json` → `android`, and update the comment there; verify `node scripts/check-permissions.js` against a prebuilt Android manifest passes

## 2. State and native button

- [x] 2.1 Map store: `myLocation: 'off' | 'locating' | 'on'` and `myPosition`, not persisted; `pointsApart` in `domain/camera-flight.ts`
- [x] 2.2 Register `location_searching` in `core/adaptive/icons.ts` and the web's `icon-data.web.ts` (Material Symbols); verify the icon registry test passes
- [x] 2.3 `my-location.ts`: `pressMyLocation()` (off → `requestPermissions()`, `'locating'`, first fresh fix → `'on'` and a flight to `max(zoom, 14)`; locating → cancel; on → fly back when away, else clear) and `clearMyLocation()`; no fix in 15 s → `'off'` and the "not found" alert; refusal → `'off'` and the alert with "Open Settings". Verify `my-location.test.ts` with `LocationManager` faked: grant, refuse, timeout (fake timers), a stale replayed fix, an Android fix in ms, cancel while locating, cancel while the prompt is open, clear when centred, fly back when panned or walked away
- [x] 2.4 `GlassRoundToggle` in `core/adaptive/map-controls.ios.tsx` and `map-controls.tsx` (off: clear glass, blue glyph; on: blue glass, white glyph; busy: spinner; label, value and hint)
- [x] 2.5 `map-screen.tsx`: the toggle at the right edge right above the map-layers button, beside the credit, browse mode only; `MyLocationDot` (accuracy, halo, shadow, dot as circle layers from `myPosition` and `myAccuracy`) in `TourMap` while on; the value says whether the map is on the dot; cleared on unmount (sign-out); `LocationManager` in `test/support/fake-maplibre.tsx`; verify navigation tests: press shows the dot and "Shown", "in the map's middle" once the map settled there, the press on the dot hides it, the button is absent while drawing and the dot stays
- [x] 2.6 Strings `map.location.*` (label, state, hints, noAccess, notFound) in `en.json` and `de-CH.json`; verify `npm run typecheck` (keys typed against `en.json`)

## 3. Web and desktop

- [x] 3.1 `web/use-my-location.web.ts`: `watchPosition` with a 15 s first-fix timer, `clearWatch` on clear and unmount, first fix flies with `moveCalmly` at `max(zoom, 14)`, the next press flies back or clears as native; the dot a DOM marker (`my-location.module.css`), the accuracy a fill layer below the tour markers, re-added on `style.load`; `PERMISSION_DENIED` / no fix through the page's snackbar; strings in `src/locales/web/*.json`
- [x] 3.2 The round button in `map-action-overlay.web.tsx` right above the menu trigger, wired in `map-page.web.tsx`; verify `my-location.test.web.tsx` with a faked map and `navigator.geolocation`: locate, clear on the dot, fly back when moved, base map switch keeps the dot, blocked, timeout, a later failed fix keeps the dot, cancel, unmount stops listening

## 4. Docs and integration

- [x] 4.1 AGENTS.md "Stack → UI": name the location control beside the controls row; verify the paragraph matches what ships
- [x] 4.2 Privacy policy: the location sentence in `public/privacy`, `public/de/privacy` and the in-app copy (`about.privacy`), its date; verify `about-content.test.ts` (website and app say the same)
- [ ] 4.3 `npm run check` passes; the owner rebuilds (`.review-kit/review-up.sh --build`) and checks in the Simulator: `sim location lat=46.5935 lon=7.909`, first press → prompt → dot at Lauterbrunnen and a flight there, pan away → press flies back, press again clears, refusal → message with Settings; on the iPhone 15 outdoors: the dot follows a short walk; on desktop Chrome: allow, block, and the button on, back, off

## Workflow follow-up

- Owner approves this proposal before implementation; implementation lands in its own pull request (`feat/<issue>-user-location`).
- New TestFlight build (native change); archive the change after merge.
