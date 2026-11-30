# Proposal

## Why

On the way to a start point or out on a tour, the first question is "where am I on this map?", and
today TourenBuddy cannot answer it: the map never shows the user's position, so users switch to
another app to find themselves on the same Swisstopo map. The native apps are about to replace the
PWA as the main way to use TourenBuddy, and this is the most visible gap left.

## What Changes

- A "My location" button on the map (iOS, Android, web and desktop). The first press asks for the
  location permission if it was never asked, then shows the user's position as a dot (with its
  accuracy) and flies the map there. Pressing it again flies back to the dot when the map was moved
  away from it (owner, 2026-11-30), or clears the dot and stops listening when the map is on it:
  two presses at most clear it.
- The permission is asked only on that first press, never at launch or sign-in. A refusal or no fix
  within 15 seconds (location services off, among others) each get a plain message (with the way
  to the system settings where the platform has one); the map stays as it was.
- The position stays on the device: it is not stored, synced or sent to the backend, and it is off
  again after the app restarts.
- iOS gains a location usage string in English and German. Android now declares the coarse and fine
  location permissions, which the store-compliance requirement currently forbids: that requirement
  changes to allow them, asked only through this button.

## Capabilities

### New Capabilities
- `user-location`: the user's own position on the map: the button, the permission flow, the dot,
  flying there and clearing it, and keeping the position on the device.

### Modified Capabilities
- `app-compliance`: the build declares a location usage string on iOS (both languages), and Android
  may request coarse and fine location (no longer forbidden), only when the user asks for their
  position.

## Impact

- Native map screen (`features/map/presentation/map-screen.tsx`): a round glass control above the
  controls row's right end (a new `GlassRoundToggle` in `core/adaptive/map-controls*`), and the
  dot drawn as map layers. MapLibre's own location module finds the position: no new dependency.
- Web map (`features/map/presentation/web/`): a control in the map's control stack, the browser's
  Geolocation API and a position layer.
- Map store: whether the position shows (session only).
- App config: the iOS usage string (`assets/locales/ios/*.json`), Android permissions taken off the
  blocked list, `permissions.json` updated (the release check compares against it). A native change:
  the owner rebuilds (`review-up.sh --build`, a new TestFlight build).
- i18n: button labels, VoiceOver hints and the three messages in `en.json` and `de-CH.json` (and
  the web namespace).
- Privacy policy (`public/privacy`, `public/de/privacy` and the in-app copy in `en.json` /
  `de-CH.json`): "the app does not use your location" becomes how it uses it, on the device only;
  the owner's legal review before release.
- No backend, migration or Worker change.
