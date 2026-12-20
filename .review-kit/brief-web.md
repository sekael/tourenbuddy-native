## Environment (platform: web)

- **App:** the web app from this checkout's development server, as the owner runs it (`npm run web`),
  at `<url>`. The orchestrator starts it (`npx expo start --web --port 8095` when the native Metro
  holds :8081) and fills in the URL. The first load after a start can take up to two minutes while it
  bundles: that wait is not a finding. The production export (`npm run build:web`) only when the issue
  is about the service worker, starting offline or the update banner; the orchestrator then names its
  URL here too.
- **Browser:** Playwright with Chromium via Bash, scripts in `.review/`. If `require('playwright')`
  fails, run `npm i --prefix .review playwright` (the browsers are cached already). A phone viewport
  (390×844, touch, mobile user agent) for every goal, and a desktop one (1280×800) where the persona
  plans at a desk.
- **Backend:** the owner's local Supabase. Nothing you do reaches production.
- **Your accounts** (yours alone, already provisioned; sign in with the password field):
  - `qa.reviewer@tourenbuddy.test` / password `Qa-Review-2026!` (main)
  - `qa.buddy@tourenbuddy.test` / password `Qa-Review-2026!` (second account, for contacts, sharing,
    blocking; a second browser context)
    If sign-in says the password is wrong, return `BLOCKED` (the orchestrator runs
    `.review-kit/qa-accounts.sh`). Sessions are per origin.
- **Email codes:** Mailpit:
  `curl -s 'http://host.docker.internal:54324/api/v1/search?query=to:qa.reviewer@tourenbuddy.test'`
  → newest `ID` → `curl -s http://host.docker.internal:54324/api/v1/message/<ID>` (code is in `Text`).
  Running on the Mac itself, not in the container: `127.0.0.1` instead of `host.docker.internal`.
- **Data rules:** you may create, edit, save, delete and block anything owned by the two QA accounts,
  including blocking one QA account from the other. Never act on data owned by any other account (seed
  users such as Patrick or Lena): view only. Name what you create so it's recognisable
  (`QA R<N> …`) and log it in `.review/created.md`.
- **Variants:** de-CH (the browser locale `de-CH`, the default, overflows first), English (`en-CH`),
  browser zoom or a 200 % text size where text is on screen, `reducedMotion: 'reduce'`. The app is
  light-only: dark mode is not a variant.
- **Offline:** `context.setOffline(true)` where a goal goes offline (only the production export has
  the service worker).
- **Kill or background:** reload the page, and close and reopen the tab, for "killed and relaunched";
  switch to another tab and back for "backgrounded".
- **Not findings:** the first-load bundling wait; the missing service worker in the development server.
- **Not checkable here** (goal checks that need them go under "Owner checks"): Web Push delivery,
  install as an app, Safari on a real iPhone.
