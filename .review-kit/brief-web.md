## Environment (platform: web)

- **App:** the web app at `http://localhost:8081`, from this checkout's development server: the
  Metro on the Mac that also serves the simulator, so both run the same code. The first load after a
  code change can take up to two minutes while it bundles: that wait is not a finding. If the URL
  doesn't answer, return `BLOCKED` with the URL.
- **Browser:** headless Chromium through Playwright, installed for you. Put your scripts in
  `.review/round-<N>/` and run them with
  `PLAYWRIGHT_BROWSERS_PATH=$PWD/.review/browsers-$(uname -s) node .review/round-<N>/<script>.mjs`
  (`import { chromium, devices } from 'playwright'` resolves through `.review/node_modules`). Launch
  with these `args` (the map needs WebGL, here in software): `--no-sandbox`,
  `--disable-dev-shm-usage`, `--use-gl=angle`, `--use-angle=swiftshader`,
  `--enable-unsafe-swiftshader`. Video: `recordVideo: { dir }` in `browser.newContext`, saved when
  the context closes. The app's confirmations are browser dialogs: `page.on('dialog', …)`, read
  `dialog.message()`, then accept or dismiss as the persona would. A phone viewport (390×844, `isMobile: true`,
  `hasTouch: true`) for every goal, and a desktop one (1280×800) where the persona plans at a desk.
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
- **Offline:** `context.setOffline(true)` while the app is open, where a goal goes offline. The
  development server has no service worker, so don't reload while offline.
- **Kill or background:** reload the page, and close and reopen the tab, for "killed and relaunched";
  switch to another tab and back for "backgrounded".
- **Not findings:** the first-load bundling wait; the missing service worker; the map's slow
  software rendering and unpainted strips (judge only whether the map responds).
- **Not checkable here** (goal checks that need them go under "Owner checks"): the service worker
  (starting offline, the update banner), Web Push delivery, install as an app, Safari on a real iPhone.
