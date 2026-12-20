## Environment (platform: ios)

- **Device:** the dedicated simulator "TB Reviewer" on the owner's Mac (iPhone, iOS 26+), running the
  TourenBuddy **Dev** build (`ch.tourenbuddy.app.dev`) with JS served live by Metro. You reach it only
  through `.review-kit/sim <verb> key=value ...` from the project root; see "Platform → ios" in your instructions.
- **Start:** `sim status`, then `sim session` (German, de-CH). The first session can take a minute.
  If the app shows the Expo dev launcher instead of TourenBuddy, run `sim relaunch` once; if it still
  does, return `BLOCKED`.
- **Backend:** the owner's local Supabase. Nothing you do reaches production.
- **Your accounts** (yours alone, already provisioned; sign in with the password field):
  - `qa.reviewer@tourenbuddy.test` / password `Qa-Review-2026!` (main)
  - `qa.buddy@tourenbuddy.test` / password `Qa-Review-2026!` (second account, for contacts, sharing, blocking)
  If sign-in says the password is wrong, return `BLOCKED` (the orchestrator runs `.review-kit/qa-accounts.sh`).
  Don't create accounts through "Konto erstellen": in this simulator iOS fills the new-password field
  with an Automatic Strong Password that can't be typed over (a simulator limit, not a finding).
- **System prompts:** after a password sign-in iOS asks "Passwort sichern?": tap `Später`.
- **Map zoom:** the map element in `sim tree` carries its zoom as value (`"Karte" value="Zoom 8x."`): read it
  before and after a zoom gesture instead of judging zoom from screenshots alone.
- **Email codes:** Mailpit, from the container:
  `curl -s 'http://host.docker.internal:54324/api/v1/search?query=to:qa.reviewer@tourenbuddy.test'`
  → newest `ID` → `curl -s http://host.docker.internal:54324/api/v1/message/<ID>` (code is in `Text`).
  Running on the Mac itself, not in the container: `127.0.0.1` instead of `host.docker.internal`.
- **Data rules:** you may create, edit, save, delete and block anything owned by the two QA accounts,
  including blocking one QA account from the other. Never act on data owned by any other account (seed
  users such as Patrick or Lena): view only. Name what you create so it's recognisable
  (`QA R<N> …`) and log it in `.review/created.md`.
- **Location:** `sim location lat=46.5586 lon=7.8350` (Lauterbrunnen) unless the issue needs another place.
  The first location use shows the system permission prompt: answer it as the persona would.
- **Face ID** (passkey sign-in): `sim faceid` succeeds, `sim faceid match=false` fails.
- **Variants:** de-CH (the default, overflows first), English (`session language=en locale=en_CH`),
  a larger text size (`textsize size=accessibility-large`), Reduce Motion (`session reduceMotion=true`:
  no travel, overshoot or press scaling). The app is light-only (`userInterfaceStyle: 'light'`): dark
  mode is not a variant. Where a goal shows system UI (sheets, menus, alerts), check once with
  `appearance mode=dark` that the app stays light throughout.
- **Kill or background:** `sim relaunch` kills the app and starts it again; `home` then `activate`
  only backgrounds it. "Killed and relaunched in the middle of an edit" needs `relaunch`.
- **Not findings:** dev-build overlays (Expo dev menu, yellow banner, LogBox toasts at the bottom),
  "Passwort sichern?", the Automatic Strong Password in "Konto erstellen", the wait for the first
  `session`. A full red error screen is a finding.
- **Not checkable here** (goal checks that need them go under "Owner checks"): push delivery, the camera,
  the device's address book, going offline, haptics, release-build speed.
