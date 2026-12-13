# Backend move and web cutover: checklist

Tick each box once its step is done and its check passed. Stop at a failed check: the stage's
rollback sits right under it. Background and reasons: `docs/vue-repo-migration.md` (B, A2).
Commands run on the Mac from this repository's root unless a step says otherwise.

Baselines recorded 2026-11-25: Vue `main` = `5c72574` (0.54.0, the copy's source); ski-route data
`version` `2026-11-17T100706`, `count` 3060.

## 0. Merge the backend move

- [x] PR #12 rebased onto `main`, re-signed, checks green
- [x] The Vue repo is unchanged since the copy; must print `0`:
      `gh api repos/sekael/tourenbuddy_frontend_vue/compare/5c72574...main --jq .ahead_by`
- [x] Squash-merge PR #12, title `chore(backend): move supabase, the worker and the ski-route job here`.
      From here on, no backend changes in the Vue repo.
- [x] Its preview cleanup passes: Actions → Web preview → the run for `feat/374-backend-move` after the
      merge is green and its log lists `Deleted …`. This proves the new `CLOUDFLARE_ACCOUNT_ID`.
- [x] Remove the web port's leftover preview (its cleanup failed on the old secret):
      `gh run rerun 45664860068 -R sekael/tourenbuddy-native`, then its log lists `Deleted …` and
      `https://feat-386-web-port.tourenbuddy-native.pages.dev` no longer shows the app.
- [x] Update locally: `git switch main && git pull` (carries the uncommitted `native-build.yml`
      change along, see "Side fix").
- [x] Archive the OpenSpec change `move-backend` (ask Claude: "archive move-backend"; its own PR).

### Side fix: native build on bundler changes

- [x] `git switch -c fix/374-native-build-metro`, `git add .github/workflows/native-build.yml`,
      commit `ci(native): build when metro.config.js changes`, push, open the PR. Changing the
      workflow file runs Native build on that PR itself: expect it green (~30 min), then merge.

## 1. Local switch and Worker (B1.1–B1.4)

- [x] B1.1 Local secrets copied (`supabase/.env`, `services/email-hook/.dev.vars`)
- [x] B1.2 Local stack runs from here
- [x] B1.3 `supabase link`; `supabase migration list --linked` shows Local = Remote
- [x] B1.4 Worker deployed from here
- [x] Rollback target noted: `cd services/email-hook && npx wrangler deployments list`; the entry
      below the newest is the Vue repo's last deploy. Its version id: `0f8977ec-3691-4b76-979c-0096e9b5b0ef`
- [x] Smoke test (skip what you already checked; the full set is
      `docs/manual-tests-preview-on-prod.md`):
  - [x] Sign-in code email arrives (prod app, your account)
  - [x] A friend request from a test account reaches your phone as a push
  - [x] Calendar sync page: "Sync now" refreshes a connected calendar, and the "Your tours in your
        calendar" link ("Copy") answers with `BEGIN:VCALENDAR` (`curl -s <link> | head -1`, with
        `https://` in place of a `webcal://`)
  - [x] Cloudflare → Workers → `tourenbuddy-email-hook` → Logs: no new errors after the next cron
        tick (every 6 h: 00, 06, 12, 18 UTC)

Rollback: `npx wrangler rollback <version id above>` in `services/email-hook/`. Secrets are
untouched by deploys (`wrangler.toml` has no `[vars]`).

## 2. Ski-route data (B1.5)

Needs PR #12 merged: GitHub dispatches only workflows on the default branch.

- [x] Baseline: `curl -s https://tourenbuddy-data.pages.dev/ski-routes.json | jq '{version, count}'`.
      Expect the values at the top, unless Swisstopo published since (mid-December).
- [x] Run it here: `gh workflow run ski-route-data.yml -R sekael/tourenbuddy-native -f force=true`,
      then follow it:
      `gh run watch -R sekael/tourenbuddy-native $(gh run list -R sekael/tourenbuddy-native --workflow ski-route-data.yml -L 1 --json databaseId -q '.[0].databaseId')`
- [x] The run is green; its "Check for a new release" step logs `Swisstopo: <v>, published: <v>`
      and "Deploy to Cloudflare Pages" ran (force rebuilds even when unchanged).
- [x] Same `version` and `count` as the baseline (same curl). With a new Swisstopo version instead,
      check the count is plausible (the job itself fails past 30 % drift without force).
- [x] A route file answers:
      `curl -s https://tourenbuddy-data.pages.dev/ski-routes/2026-11-17T100706/routes/1020.json | jq .properties.target_name`
- [x] The app's map shows ski routes (ski layer on, Swiss Alps, zoom 11+).
- [x] Stop the Vue job: `gh workflow disable ski-route-data.yml -R sekael/tourenbuddy_frontend_vue`
- [x] This repo's job is scheduled: `gh api repos/sekael/tourenbuddy-native/actions/workflows/ski-route-data.yml --jq .state`
      prints `active`.

Rollback: Cloudflare → Pages → `tourenbuddy-data` → Deployments → the previous one → Rollback;
`gh workflow enable ski-route-data.yml -R sekael/tourenbuddy_frontend_vue` and
`gh workflow disable ski-route-data.yml -R sekael/tourenbuddy-native`.

## 3. Issues (B1.6)

Needs PR #12 merged: issue forms and `issues` workflows come from the default branch.

- [x] Labels: `gh label clone sekael/tourenbuddy_frontend_vue -R sekael/tourenbuddy-native`
      (skips the existing `bug`), then `gh label list -R sekael/tourenbuddy-native | grep -E '^(bug|user-feedback)\s'`
      lists both.
- [x] Token: github.com → Settings → Developer settings → Personal access tokens → **Tokens
      (classic)** → scope `project` only (the repository is public; a fine-grained token's project
      permission covers organization boards, not the user board). Expiry: one year.
      Renewal date: `26-11-2027` (put it in your calendar: when it lapses, issues silently stop
      landing on the board).
- [x] `gh secret set ADD_TO_PROJECT_PAT -R sekael/tourenbuddy-native` (paste the token)
- [x] Test: `gh issue create -R sekael/tourenbuddy-native --title "test: add-to-project" --body "pipeline test" --label bug`;
      Actions → "Add issues to TouringBuddy project" is green; the issue shows on
      https://github.com/users/sekael/projects/1
- [x] Delete it: `gh issue delete 15 -R sekael/tourenbuddy-native --yes`
- [x] The forms render: https://github.com/sekael/tourenbuddy-native/issues/new?template=bug_report.yml
      and `?template=beta_feedback.yml` (open only, don't submit)

## 4. Remove the backend from the Vue repo (B2)

After stages 2 and 3. Claude can prepare this branch for review ("prepare B2 in the Vue checkout").
By hand, in `tourenbuddy_frontend_vue/`:

- [x] `git switch main && git pull && git switch -c chore/remove-backend`
- [x] Optional: copy `supabase/snippets/` (tracked scratch queries) somewhere else first; they go
      with `supabase/`.
- [x] Delete:
      ```sh
      git rm -r supabase services scripts/ski-routes scripts/migrate-phones-to-e164.ts \
        test/scripts/ski-routes .github/workflows/ski-route-data.yml \
        .github/workflows/add-to-project.yml .github/ISSUE_TEMPLATE \
        docs/notifications.md docs/moderation.md docs/supabase-rpc-authorization.md \
        docs/ski-route-data.md docs/ski-route-hosting.md docs/track-routing.md \
        docs/distance-limits.md docs/friendships-and-tour-visibility.md \
        docs/otp-and-email-autofill.md docs/realtime-and-pwa-energy.md \
        docs/manual-tests-preview-on-prod.md
      ```
      Ignored local files (`supabase/.env`, `.dev.vars`, `.temp`) stay on disk; delete them by hand
      once the stack runs from here.
- [x] Point to `sekael/tourenbuddy-native` instead (one line each, no rewrite: the repo is archived
      at the cutover):
  - [x] README: "2. Start local Supabase stack", "Auth email & SMS — local delivery modes", "Local
        test users (seeded)", "Database changes", the Worker lines in "Tech Stack", `supabase/`
        in "Project Structure"
  - [x] `.claude/conventions.md` "Supabase / Database" → AGENTS.md "Database and Worker" there
  - [x] `.claude/env-ci.md` "Ski-route data" and "Worker"; `.claude/testing.md` (pgTAP, Worker)
  - [x] `AGENTS.md` (database rules, Worker, notifications), `.claude/workflow.md` ("Database
        Workflow"), `.claude/structure.md` (`supabase/`, `services/` in the tree). Their content
        lives here already: AGENTS.md "Database and Worker" and "Structure".
- [x] `npm run lint && npm run type-check && npm test` pass (the deleted
      `test/scripts/ski-routes` took its script along).
- [x] Commit `chore(backend): move the backend to sekael/tourenbuddy-native`, PR, checks green,
      squash-merge. A `chore` title cuts no Vue release.
- [x] The PWA still deploys: the Vue repo's next preview or release run is green.

Rollback: revert the PR in the Vue repo.

## 5. Transfer the Vue issues

- [x] Count first: `gh issue list -R sekael/tourenbuddy_frontend_vue --state open --limit 500 --json number -q length`
      → `31`
- [x] Transfer (labels carry over by name, project items stay):
      ```sh
      gh issue list -R sekael/tourenbuddy_frontend_vue --state open --limit 500 --json number -q '.[].number' |
        xargs -I{} gh issue transfer {} sekael/tourenbuddy-native -R sekael/tourenbuddy_frontend_vue
      ```
- [x] The Vue repo lists `0` open issues (same count command); the board still shows them.
- [x] An old link redirects, e.g. `https://github.com/sekael/tourenbuddy_frontend_vue/issues/374`.

No bulk rollback: a single issue goes back with `gh issue transfer` the other way.

## 6. Soak, one week

- [x] Monday 04:17 UTC: this repo's scheduled ski-route run is green
      (`gh run list -R sekael/tourenbuddy-native --workflow ski-route-data.yml -L 1`)
- [x] Worker logs clean, crons ran; notification emails and pushes arrive in real use
- [x] Any database change in this period went the AGENTS.md way: local stack, pgTAP, PR,
      `supabase db push --dry-run` lists only the new file, `supabase db push`, then
      `supabase migration list --linked` shows Local = Remote

## 7. Web cutover (A2, #374)

The web app moves to `https://tourenbuddy.ch`. `test.tourenbuddy.ch` keeps serving the same app,
without a redirect. They are separate origins: what a user has on `test` (session, settings, push,
offline regions, installed icon) stays there, and on the apex they start fresh. Passkeys work on both.

Pick a quiet hour: steps 6–8 belong together.

1. - [x] Previews are complete: in the latest preview, push can be turned on and the calendar feed
         link works (`VAPID_PUBLIC_KEY`, `NOTIFY_HOOK_URL` set here, equal to the Vue values).
2. - [x] Cutover PR, title `chore: release 1.0.0` (any small change; a docs line will do). In the
         squash-merge dialog, end the extended description with its own paragraph
         `Release-As: 1.0.0`: release-please reads the trailer from the commit body only, and
         drops it once 1.0.0 is tagged (nothing to remove afterwards). Check: the release PR's
         title now says `release tourenbuddy-native 1.0.0`. If not, the trailer was lost: merge
         another PR with it.
3. - [x] `gh variable set WEB_DEPLOY --body true -R sekael/tourenbuddy-native`
4. - [x] Before step 11 (steps 5–10 need not wait): a notification tap must stay on the origin it
         was received on. The Worker sends one link (`APP_URL`) to every subscription, and
         `notificationclick` in `src/sw.web.ts` opens it as is, so one of the two domains sends its
         users to the other, signed out. Fix: open only the link's path and query on
         `self.location.origin`. PR titled `fix(web): open notification links on the current origin`,
         squash-merge, then merge the release PR it brings (1.0.1; also submits iOS 1.0.1 to
         TestFlight). Installed apps get the fix once their user taps "Neu laden".
5. - [x] Close and reopen the release PR (runs its checks), merge it. Release → `site` deploys the
         web build to `tourenbuddy-native` production, which already serves `tourenbuddy.ch`: the
         app is public on the apex from here. `native` submits iOS 1.0.0 to TestFlight.
6. - [x] Before moving the `test` domain, check the new build where it already runs:
     - [x] https://tourenbuddy.ch: the app loads; sign in (code, then a passkey), map, tours, push
           toggle, calendar "Sync now"
     - [x] With the app loaded once, https://tourenbuddy.ch/privacy and `/de/terms` still show the
           legal pages, not the app
     - [x] Legal pages and app files still served on the apex:
           `curl -s https://tourenbuddy.ch/privacy | grep -o '<title>[^<]*'`;
           `curl -sI https://tourenbuddy.ch/.well-known/apple-app-site-association` → `200`,
           `content-type: application/json`, no redirect; `curl -s https://tourenbuddy.ch/app-config.json`
7. - [x] Move the `test` domain: Cloudflare → Pages → `tourenbuddy` → Custom domains →
         `test.tourenbuddy.ch` → Remove; Pages → `tourenbuddy-native` → Custom domains → Set up
         `test.tourenbuddy.ch`. `tourenbuddy.ch` stays listed there too. Expect a few minutes until
         DNS and the certificate are active.
8. - [x] Same hour, stop the Vue deploys:
         ```sh
         for w in build-web-and-push.yml release.yml deploy-preview.yml cleanup-preview.yml; do
           gh workflow disable "$w" -R sekael/tourenbuddy_frontend_vue
         done
         ```
9. - [x] On a phone with the installed PWA (from `test`): "Eine neue Version ist verfügbar" →
         "Neu laden"; still signed in, settings kept, offline regions there, a test push arrives.
         Profile footer shows 1.0.0 or later.
10. - [x] Supabase → Authentication:
      - [x] URL Configuration: Site URL `https://tourenbuddy.ch`; Redirect URLs list both
            `https://tourenbuddy.ch/**` and `https://test.tourenbuddy.ch/**` (previews stay)
      - [x] Passkeys: origins list both `https://tourenbuddy.ch` and `https://test.tourenbuddy.ch`
            (set up that way; relying party unchanged)
11. - [x] Point notification links at the apex (after steps 4 and 9):
         `cd services/email-hook && npx wrangler secret put APP_URL`, value `https://tourenbuddy.ch`
         without a trailing slash. It takes effect at once. Then trigger a notification:
      - [x] The email link opens `https://tourenbuddy.ch/?notification=…` (on an iPhone with the app,
            it opens the app)
      - [x] A push tapped in the PWA installed from `test` opens inside that PWA, still signed in
      - [x] A push tapped in the app on the apex opens there
12. - [x] Your own phone, if you switch to the apex: turn push off in the `test` app (else every push
         arrives twice), remove its icon, install from https://tourenbuddy.ch, sign in, turn push on,
         download offline regions again.
13. - [x] `www.tourenbuddy.ch` answers `522` today. Send it to the apex: Cloudflare →
         `tourenbuddy.ch` → Rules → Redirect Rules, `www` → `https://tourenbuddy.ch`, 301, keeping
         path and query (needs a proxied DNS record for `www`). Check:
         `curl -sI https://www.tourenbuddy.ch/privacy` → `301` to the apex path.
14. - [x] Once the 1.0.0 build has finished processing in TestFlight: App Store Connect → submit it
         for review, so the App Store starts at 1.0.0 too. A fix for a rejection ships as 1.0.1 on
         every platform.

Rollback while the old Pages project exists:

- Move `test.tourenbuddy.ch` back to `tourenbuddy` and re-enable the four Vue workflows
  (`gh workflow enable …`). Installed PWAs pick up the old build as another update.
- `npx wrangler secret delete APP_URL` in `services/email-hook/` (links go to `test` again).
- Supabase Site URL back to `https://test.tourenbuddy.ch`.
- `gh variable delete WEB_DEPLOY -R sekael/tourenbuddy-native`, then put the public pages alone back
  on the apex: `npx wrangler pages deploy public --project-name tourenbuddy-native --branch main`
  (only after `test` has moved back). Browsers that already loaded the app on the apex keep their
  cached copy.

## 8. After the cutover

- [x] Two quiet weeks later: Cloudflare → Pages → `tourenbuddy` → delete its preview deployments,
      then the project (`npx wrangler pages project delete tourenbuddy`). This ends the domain
      rollback.
- [x] Vue: `gh workflow disable analyze-and-test.yml -R sekael/tourenbuddy_frontend_vue`,
      same for `test-build-web.yml`, then `gh repo archive sekael/tourenbuddy_frontend_vue --yes`.
      Accepted: the bug-report links in iOS 0.2.x and the PWA stop working.
- [x] Ask Claude to sweep the cutover-era text here (AGENTS.md "until the cutover",
      `docs/vue-repo-migration.md`, `docs/publishing.md` "Cloudflare Pages", the
      `tourenbuddy_frontend_vue` exclude in `tsconfig.json`) and to make the apex the default app URL
      (`DEFAULT_APP_URL` in the Worker's `notify.ts`, its comments and `SETUP-NOTIFICATIONS.md`;
      Worker deploy afterwards).
