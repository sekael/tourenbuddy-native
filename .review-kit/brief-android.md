## Environment (platform: android)

- **Device:** the dedicated emulator "TB_Reviewer" on the owner's Mac (Pixel, newest Android, Google
  Play image), running the TourenBuddy **Dev** build (`ch.tourenbuddy.app.dev`) with JS served live by
  Metro. You reach it only through `.review-kit/droid <verb> key=value ...` from the project root; see
  "Platform → android" in your instructions.
- **Start:** `droid status`, then `droid session` (German, de-CH). The first session installs Appium's
  helper apps on the emulator and can take a minute. If the app shows the Expo dev launcher or a
  "Unable to load script" screen instead of TourenBuddy, run `droid relaunch` once; if it still does,
  return `BLOCKED`.
- **Backend:** the owner's local Supabase. Nothing you do reaches production.
- **Your accounts** (yours alone, already provisioned; sign in with the password field):
  - `qa.reviewer@tourenbuddy.test` / password `Qa-Review-2026!` (main)
  - `qa.buddy@tourenbuddy.test` / password `Qa-Review-2026!` (second account, for contacts, sharing, blocking)
  If sign-in says the password is wrong, return `BLOCKED` (the orchestrator runs `.review-kit/qa-accounts.sh`).
  Don't create other accounts unless the issue is about sign-up.
- **System prompts:** Android asks for permissions the first time the app needs them (location,
  notifications): answer as the persona would. Google may offer to save the password after sign-in:
  dismiss it. Neither is a finding.
- **Map zoom:** if the map element in `droid tree` carries a zoom value (`value="Zoom 8x."`), read it
  before and after a zoom gesture; if it doesn't, compare screenshots and say so in the report.
- **Email codes:** Mailpit, from the container:
  `curl -s 'http://host.docker.internal:54324/api/v1/search?query=to:qa.reviewer@tourenbuddy.test'`
  → newest `ID` → `curl -s http://host.docker.internal:54324/api/v1/message/<ID>` (code is in `Text`).
- **Data rules:** you may create, edit, save, delete and block anything owned by the two QA accounts,
  including blocking one QA account from the other. Never act on data owned by any other account (seed
  users such as Patrick or Lena): view only. Name what you create so it's recognisable
  (`QA R<N> …`) and log it in `.review/created.md`.
- **Location:** `droid location lat=46.5586 lon=7.8350` (Lauterbrunnen) unless the issue needs another
  place. Set it again after every `droid session`.
- **No passkeys:** passkey sign-in (Face ID) is iOS-only; its absence on Android is not a finding.
