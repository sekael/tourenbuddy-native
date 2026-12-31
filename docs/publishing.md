# Publishing

How a change reaches the App Store and the public pages on tourenbuddy.ch, and the one-time setup
behind it. Android ships later: what it still needs is under "Android (later)". The web app is the
port of the Vue PWA (change `port-pwa-web`): each merge to `main` deploys it to the
acceptance stage `uat.tourenbuddy.ch` (UAT, #130), and each release to `tourenbuddy.ch` while the
repository variable `WEB_DEPLOY` is `true`. Every part of a release skips with a notice until its
secrets exist, so the workflow stays green before setup.
Follow the setup in order: `EXPO_TOKEN` comes last, because it turns the store builds on.

**Going live with the risk assessment (#129):**
[go-live-risk-assessment.md](./go-live-risk-assessment.md), step by step.

## Release flow

1. Pull requests are squash-merged into `main`. The squash title is a conventional commit
   (`feat(auth): …`, `fix: …`); release-please reads only that title.
2. Before testing the last candidate (step 5), turn the user-facing changes logged in
   `docs/release-notes.md` ("Unreleased") into the in-app release note, in a pull request of its
   own (that file, "At release"): users see it in their inbox on the first start of the new
   version, on every platform. The release pull request's description opens with this reminder
   (`pull-request-header` in `release-please-config.json`).
3. `release.yml` keeps a release pull request open with the next version and the changelog. It is
   opened with the workflow's `GITHUB_TOKEN`, and GitHub starts no workflows for that token's pull
   requests, so it shows no checks. It only changes `package.json`, `package-lock.json`,
   `.release-please-manifest.json` and `CHANGELOG.md`; to run the checks anyway, close and reopen
   it.
4. **Candidate**, on its own: once a merge has reached UAT, `candidate.yml` builds both UAT apps from
   what merging the release pull request would put on `main`, submits them (TestFlight, and a draft
   on Play's internal track to roll out by hand), tags that state `uat/<version>-<n>` and says so on
   the pull request. It builds only if a release pull request is open and the native apps changed
   since the version's last candidate: `scripts/candidate-diff.sh` lists what doesn't count (docs,
   tests, the backend, the website). Merges during a build share the next one. After a failed build:
   `gh workflow run candidate.yml`. A Worker change must be deployed to UAT by hand ("UAT backend",
   "Worker changes").
5. **Test** the latest candidate before a release: "UAT apps", "Check", and what changed, on both
   phones and `https://uat.tourenbuddy.ch`. A problem is fixed by a pull request to `main`, which
   brings the next candidate.
6. **Merge the release pull request.** This tags the release, then `release.yml` stops unless its
   latest candidate covers every change to the native apps. Merged while the candidate was still
   building? Once that is done, re-run the failed job.
7. **Production's backend**, while the run waits for your approval. Clients come after it, so they
   never meet the old schema. If the release carries migrations or Worker changes, in the main
   checkout:

   ```sh
   git fetch --tags && git switch --detach tourenbuddy-native-v<version>
   supabase db push --remote --dry-run
   supabase db push --remote
   (cd services/email-hook && npm ci && npx wrangler@latest deploy)
   git switch main
   ```

8. **Approve:** Actions → the Release run → Review deployments → `production` → Approve and deploy.
   An approval left for 30 days fails the run; re-run its failed jobs. Then these jobs run:
   - **site:** `public/` as it is (the legal pages, the association file and `app-config.json`),
     deployed to the Cloudflare Pages project `tourenbuddy-native` (production branch `main`,
     served on `tourenbuddy.ch`). With `WEB_DEPLOY` = `true`, the web build instead
     (`npm run build:web`: the export, which copies `public/`, plus the service worker); it fails
     rather than deploy without `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
   - **apps / ios** and **apps / android** (`store-build.yml`, which the candidate uses too):
     `eas build --profile production --local` on GitHub's runners, then `eas submit`: to TestFlight,
     and to the Play internal track as a draft (`eas.json`). The runners are free for this public
     repository, while EAS's free plan has 15 iOS builds a month and stops a build after 45 minutes,
     which Android exceeds. A local build still takes the signing credentials and the build number
     from EAS (`appVersionSource: remote`), but no variable with the visibility Secret. Android
     needs the repository secret `GOOGLE_SERVICES_JSON` and fails without it ("Android (later)",
     step 2); the submission needs the Google service account key on EAS (step 3).
9. In App Store Connect, the build reaches TestFlight after Apple's processing; submit it for review
   from there. In the Play Console, start the internal testing draft's rollout ("From internal
   testing to production", step 1).

**The release stopped at `candidate`:** nothing was deployed. Either fix forward, with a pull request
whose title makes a new version (`fix: …`), a candidate and that release; or, in an emergency or
after looking at the difference the job prints, declare the released commit its own candidate and
re-run the job:

```sh
git fetch --tags
git tag uat/<version>-<next n> tourenbuddy-native-v<version>
git push origin uat/<version>-<next n>
gh run rerun <run id> --failed
```

The marketing version comes from `package.json`, which only release-please changes.

The backend has no release of its own: the owner ships it by hand in step 7 ("UAT backend", "To
production"; AGENTS.md, "Database and Worker"). `ski-route-data.yml` publishes the ski-route dataset
to the Pages project `tourenbuddy-data` weekly, on its own (`docs/ski-route-data.md`).

## Device checks before review

On the iPhone 15, with the TestFlight build (the store identity: the association file comes through
Apple's CDN, as for users), before submitting it for review. These need a real device:

- Sign-in code: the code from Mail is offered above the keyboard and signs in on its own.
- Restart the phone, wait a minute without unlocking, unlock and open the app: still signed in.
- Create account with **Use Strong Password**: Passwords holds it for `tourenbuddy.ch`; after
  signing out, the account is offered above the keyboard and Face ID fills both fields.

## Checks on pull requests

- `checks.yml`: lint, type check, tests and the web build (`npm run build:web`), on every pull
  request.
- `worker.yml`: the Worker's tests (`npm test` in `services/email-hook/`), when a pull request
  changes it.
- `database.yml`: when a pull request changes `supabase/`, every migration and the seed replayed on
  a throwaway local stack, then the pgTAP suites.
- `audit.yml`: known vulnerabilities in the three lockfiles (`node scripts/audit.mjs`), when a pull
  request changes a manifest or a lockfile, and every weekday on `main`; a scheduled failure opens
  the issue "Vulnerable dependency found", or "Dependency audit could not run" when the check did
  not finish (`docs/security.md`, "Dependencies").
- `native-build.yml`: release builds of the store identity (`APP_VARIANT=prod`) without signing,
  iOS for the Simulator on `macos-26` and an Android APK on `ubuntu-latest` (without the Firebase
  file, so no secrets), when a pull request changes native inputs (dependencies, `app.config.ts`,
  `eas.json`, `modules/`, images, `permissions.json`), weekly on `main` and on demand (Actions →
  Native build → Run workflow). Both run the **permission review:** the usage descriptions and
  background modes in the built `Info.plist`, and the permissions in the APK, must match
  `permissions.json`. A new entry is a decision: block it in `app.config.ts`, or add it to
  `permissions.json` and update the App Store privacy labels or the Play data safety form in the
  same pull request. The Android job also checks the 16 KB page alignment of the native
  libraries, which Google Play requires for updates from 2027-02-01.

A pull request gets no web preview (#130): try it on the local stack, then on UAT after the merge.
`uat.yml` runs on every merge to `main`: the database checks above, the new migrations to the UAT
project, then the web app to `https://uat.tourenbuddy.ch`. That address always shows the latest
`main`; the version line in Profile names the commit.

## One-time setup

### GitHub

- Settings → General: default branch `main`, squash merging only, the pull request title as the
  default squash message.
- Settings → Actions → General → Workflow permissions: allow GitHub Actions to create pull
  requests (release-please opens the release pull request).
- Settings → Rules: protect `main` with required pull requests, signed commits and squash merges.
  Do not require status checks: the release pull request never gets any (see the release flow), so
  it could not be merged.
- The environment `production`, which holds every release until you approve it. **Without it, GitHub
  creates one that asks nobody.** It is free for a public repository:

  ```sh
  gh api -X PUT repos/sekael/tourenbuddy-native/environments/production --input - \
    <<< "{\"prevent_self_review\":false,\"reviewers\":[{\"type\":\"User\",\"id\":$(gh api user --jq .id)}]}"
  ```

  Check: Settings → Environments → `production` lists you under Required reviewers.
- Settings → Security and quality → Advanced Security: turn on Dependabot alerts, Dependabot
  security updates, push protection (secret scanning itself runs on its own for a public
  repository) and private vulnerability reporting (`SECURITY.md` points reporters there). What
  each does and what to do when one fires: `docs/security.md`.
- Settings → Secrets and variables → Actions, repository secrets for the public pages:

  | Secret                  | Value                                                       |
  | ----------------------- | ----------------------------------------------------------- |
  | `CLOUDFLARE_API_TOKEN`  | Cloudflare API token with Account → Cloudflare Pages → Edit |
  | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account id                                       |

  And for the released web build (`WEB_DEPLOY`), **production** values, the same as the Vue
  repository's secrets of the same names. URLs include `https://`:

  | Secret              | Value                                                              |
  | ------------------- | ------------------------------------------------------------------ |
  | `SUPABASE_URL`      | Supabase project URL                                               |
  | `SUPABASE_ANON_KEY` | Supabase anon key                                                  |
  | `NOTIFY_HOOK_URL`   | Worker URL (account deletion, calendar sync and feed, SLF snow)    |
  | `VAPID_PUBLIC_KEY`  | Web Push public key; must equal the Worker's `VAPID_PUBLIC_KEY`    |

  Repository variable `WEB_DEPLOY`: `true` deploys the web app with each release (unset: `public/`
  only).

- Issues: secret `ADD_TO_PROJECT_PAT` (a token with project write) lets `add-to-project.yml` put
  issues labeled `bug` or `user-feedback` on the backlog project. The issue forms (the app's
  feedback sheet opens them) set those labels only if they exist here: copy them once with
  `gh label clone sekael/tourenbuddy_frontend_vue -R sekael/tourenbuddy-native`.

### UAT backend

The acceptance stage (UAT, #130): a second Supabase project, a second Worker and
`https://uat.tourenbuddy.ch`, where merged changes run before production. Everything works there as
in production, real mail, SMS and Web Push included. Its data stays from release to release, though
nothing guarantees it forever. Never copy production data into it, and never give its Worker
production's Supabase values: it would act on real accounts.

Migrations reach it only from `main` (`uat.yml`, after the pgTAP suites pass). The project is called
`tourenbuddy-preview` and its GitHub secrets `PREVIEW_…`, from when it served pull request previews.

1. Supabase dashboard → New project (`tourenbuddy-preview`, the production project's region).
2. Copy the **Session pooler** connection string (Connect; GitHub's runners have no IPv6, which the
   direct connection needs) and fill in the password, percent-encoded. Then, from `main`, fill the
   empty database (Supabase CLI 3):

   ```sh
   supabase db push --remote="<UAT connection string>" --dry-run
   supabase db push --remote="<UAT connection string>"
   ```

   Not `supabase/seed.sql`: its passwords are public in this repository.
3. Authentication in the dashboard; a new project starts with Supabase's defaults, not
   `config.toml`:
   - Sign In / Providers → Email: **Confirm email** on, **Email OTP length** 6 (the app takes exactly
     six digits), and the settings of "Supabase auth", step 2.
   - Emails → SMTP Settings: custom SMTP (Brevo), and Emails → Templates, **Magic Link** and
     **Confirm signup**: paste `supabase/templates/sign-in-code.html` (Supabase's own hold only a
     link, no code). They send while the Send Email hook of step 5 is off.
   - Phone (for friend features): on, with Twilio placeholders and test numbers with fixed codes, as
     under `[auth.sms.test_otp]` and `[auth.sms.twilio]` in `config.toml`. The test numbers never
     send an SMS: use them for routine tests. Any other number gets a real one once step 5 is done.
   - URL Configuration: Site URL `https://uat.tourenbuddy.ch`, the only redirect URL
     `https://uat.tourenbuddy.ch/**`.
   - Passkeys: on, display name `TourenBuddy UAT`, relying party ID `uat.tourenbuddy.ch`, origin
     `https://uat.tourenbuddy.ch`. Its own ID keeps test passkeys apart from production's.
   - A test account with a password: "Supabase auth", step 5.
4. **The Worker** `tourenbuddy-email-hook-uat` (`[env.uat]` in `wrangler.toml`). `--env uat` on every
   command: **without it, the command changes production.**

   ```sh
   cd services/email-hook && npm ci
   npx wrangler@latest deploy --env uat        # prints its URL
   npx wrangler@latest secret put <NAME> --env uat
   ```

   | Secret                                               | Value                                                       |
   | ---------------------------------------------------- | ----------------------------------------------------------- |
   | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`          | the **UAT** project's                                       |
   | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`              | a new pair (`SETUP-NOTIFICATIONS.md`, step 1)               |
   | `VAPID_SUBJECT`                                      | as production: `mailto:no-reply@tourenbuddy.ch`             |
   | `NOTIFY_WEBHOOK_SECRET`                              | new: `openssl rand -base64 32`                              |
   | `BREVO_API_KEY`                                      | a key of its own, `tourenbuddy-uat`                         |
   | `BREVO_TEMPLATE_…` (all 12)                          | as production: the template numbers                         |
   | `TWILIO_ACCOUNT_SID`, `TWILIO_MESSAGING_SERVICE_SID` | as production                                               |
   | `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`        | a key of its own, `tourenbuddy-worker-uat` (`SETUP-SMS.md`) |
   | `SEND_EMAIL_HOOK_SECRET`, `SEND_SMS_HOOK_SECRET`     | from step 5                                                 |
   | `MODERATION_EMAIL`                                   | `feedback@tourenbuddy.ch`; left out, no report alerts       |
   | `HEALTH_SECRET`                                      | new: `openssl rand -base64 32`, for the check below         |

   Many at once: `npx wrangler@latest secret bulk <file> --env uat`, the file (`NAME=value` lines)
   outside the repository and deleted afterwards.

   `APP_URL` is set in `wrangler.toml`. The APNs and FCM secrets: "UAT apps", step 4.
   Brevo's sending quota and Twilio's balance are shared with production: set a usage alert in
   Twilio.

   A restricted Brevo key needs read access to the account (the check below) and write access to
   transactional email (the codes). Brevo's **Authorized IPs** must be off for API keys: a Worker has
   no fixed address.

   Check, after step 5: `database`, `mail`, `sms` and `notifications` all say `ok` (`backup` is
   stale here, as UAT has none). `mail` doesn't show whether the key may send: only a code does.

   ```sh
   curl -s "<UAT worker url>/health" -H "Authorization: Bearer <HEALTH_SECRET>" | jq
   ```
5. **Connect the two**, in the UAT project's dashboard:
   - Authentication → Auth Hooks: **Send Email** (HTTPS, `<UAT worker url>/`) and **Send SMS**
     (`<UAT worker url>/sms`). Generate each secret and put it into the UAT Worker right away.
   - SQL Editor, the same `NOTIFY_WEBHOOK_SECRET` as above:

     ```sql
     select vault.create_secret('<UAT worker url>', 'notify_hook_url');
     select vault.create_secret('<NOTIFY_WEBHOOK_SECRET>', 'notify_webhook_secret');
     ```

   GitHub → Settings → Secrets and variables → Actions:

   | Secret                      | Value                               |
   | --------------------------- | ----------------------------------- |
   | `PREVIEW_SUPABASE_URL`      | the UAT project's URL               |
   | `PREVIEW_SUPABASE_ANON_KEY` | its anon key                        |
   | `PREVIEW_SUPABASE_DB_URL`   | the connection string from step 2   |
   | `PREVIEW_NOTIFY_HOOK_URL`   | the UAT Worker's URL                |
   | `PREVIEW_VAPID_PUBLIC_KEY`  | the UAT Worker's `VAPID_PUBLIC_KEY` |

6. **The domain**, after `uat.yml` has deployed once (`gh workflow run uat.yml`): Cloudflare →
   Workers & Pages → `tourenbuddy-native` → Custom domains → add `uat.tourenbuddy.ch`. Once it is
   active: `tourenbuddy.ch` → DNS → the `uat` record → target `uat.tourenbuddy-native.pages.dev`,
   **Proxied**. Until that change, or unproxied, the address shows the **production** app. Check:
   Profile shows a commit behind the version (`1.9.0 · 1a2b3c4`); production shows none.
7. Check the whole: sign in with a mailed code (some mailboxes, Proton for one, delay it: Brevo →
   Transactional → Logs shows whether it was sent), confirm a real phone number by SMS, turn on push,
   and send that account a friend request from another. The mail and the push link to
   `uat.tourenbuddy.ch`.

**Worker changes** go to UAT right after the merge (`npx wrangler@latest deploy --env uat`), to
production with the release ("Release flow", step 7).

**Reset:** the push fails with `Remote migration versions not found` when the database holds a
migration `main` lacks. That takes a push by hand from a branch, or one from before #130, when pull
requests still migrated it. Reset it from an up-to-date `main`; this **deletes everything in it**,
so read the target twice: `supabase db reset --remote="<UAT connection string>" --no-seed`, then
create the test account again, and the two Vault secrets of step 5 if they are gone
(`select name from vault.secrets;`).

A free project pauses after a week without use, and the push fails: resume it in the dashboard, then
`gh workflow run uat.yml`.

**To production:** with the release ("Release flow", step 7), from its tag. An urgent fix alone: from
an up-to-date `main`, after the pull request is merged:

```sh
supabase migration list --remote   # the linked project: production
supabase db push --remote --dry-run
supabase db push --remote
```

CLI 3 targets the **local** database without `--remote`. Link only the main checkout to production
(`supabase link --project-ref <production ref>`), never a feature worktree.

**New terms of use** need no database change. Each app asks its user to accept the text it carries:
change the text (`about.terms`, `public/terms`, `public/de/terms`), set `TERMS_VERSION`
(`src/features/terms/domain/terms.ts`) to its date, never a future one, and say what changed in
`terms.whatChanged` of every catalog. TestFlight and Play testers then accept the new terms while
store users stay on the ones they accepted, until they update.

`terms_current_version()` is the oldest version still let in. Raise it only when everyone must have
accepted newer terms, whatever app they use: every app with an older text then asks for an update and
nothing else works. That takes a migration of its own, pushed once the new version is out in both
stores at 100 % and on the web, not only in the test tracks. `supabase db push` applies every pending
migration and can't leave one out, so merge it no earlier than that.

### Cloudflare Pages

```sh
npx wrangler pages project create tourenbuddy-native --production-branch main
```

Custom domains: `tourenbuddy.ch` and `test.tourenbuddy.ch` (the PWA's old origin: its users keep
their session, push and offline regions there), and `uat.tourenbuddy.ch` for the branch alias `uat`
("UAT backend", step 6).
`www.tourenbuddy.ch` redirects to the apex: Cloudflare → `tourenbuddy.ch` → Rules → Redirect Rules,
301, path and query kept (needs a proxied DNS record for `www`). Notification emails and pushes link
to the apex (the Worker's `APP_URL`, `services/email-hook/SETUP-NOTIFICATIONS.md`).

A new web origin also goes into Supabase → Authentication → URL Configuration (today: Site URL
`https://tourenbuddy.ch`; Redirect URLs `https://tourenbuddy.ch/**`,
`https://test.tourenbuddy.ch/**`), the Worker's CORS
allowlist (`services/email-hook/src/config.ts`, then deploy the Worker), and the passkey origins
(Supabase auth, step 3) if passkeys should work there.

### Health check

`.github/workflows/health.yml` asks every 15 minutes whether the website, the database's API and the
Worker answer, whether three sign-in settings are as "Supabase auth", step 2 says, whether the
Worker's keys for the database, Brevo and Twilio still work, and whether
every setting a code or a notification needs is there. GitHub
mails a failed run (`docs/security.md`, "Backups and alerts"; what to do then:
`docs/incident-response.md`, "The health check failed"). Once, after the pull request with the
workflow is merged:

1. A secret both sides share: `openssl rand -base64 32`.
2. The Worker: `cd services/email-hook && npx wrangler@latest secret put HEALTH_SECRET`, then
   `npx wrangler@latest deploy` (the route `/health` is new).
3. GitHub: `gh secret set HEALTH_SECRET`, the same value.
4. Try it: `gh workflow run health.yml`, then `gh run watch`. All four steps pass. A part that
   answers `"off"` names a setting the Worker never got: `docs/incident-response.md`, "The health
   check failed".
5. The mail: GitHub → your picture → Settings → Notifications → System → Actions: Email on, "Only
   notify for failed workflows".
6. Switch the schedule on: `gh variable set HEALTH_CHECK --body true`. Until then only a run
   started by hand does anything. `--body false` stops it again.

### Database backup

`scripts/db-backup/backup.sh` dumps the production database once a day on your Mac, encrypts the
dump for a key that is not on the Mac, and stores the encrypted file for 30 days in a private
bucket at Infomaniak in Switzerland (`docs/security.md`, "Backups and alerts"). The readable dump
never leaves the Mac, and the database password never reaches GitHub. The Supabase Free plan
keeps no backup. Once, after the pull request is merged, the migration is pushed
(`supabase db push --remote`: the table `backup_log`) and the Worker is deployed:

1. **The privacy policy first.** The privacy policy and the deletion page name the backup: we
   make and encrypt it, Infomaniak keeps it in Switzerland, and deleted data stays in it for up to
   30 days. Have those sentences reviewed like the rest (Public pages, step 1). They go live with
   the release that contains them: make the first backup after that release. App Privacy and Data
   safety stay as they are: no new data and no new purpose.
2. **The tools.** `brew install age awscli postgresql@17 openstackclient`. `postgresql@17` is
   there for its `pg_dump`, which must be the version production runs (Supabase dashboard →
   Settings → Infrastructure; 17 today); nothing is started. FileVault must be on (System Settings
   → Privacy & Security): the Keychain is only as safe as the disk.
3. **The key.** Outside the repository: `age-keygen -o backup-key.txt`. It prints
   `Public key: age1…`. The file is the only thing that opens a backup, and it is in no backup
   itself: put it into your password manager, keep one copy offline, and leave none on the Mac.
4. **The storage.** At Infomaniak, order Public Cloud (`https://shop.infomaniak.com/order/public_cloud`)
   and create a project for the backup alone: storage keys reach everything in their project.
   Storage is billed by size, and 30 small files cost next to nothing; check the current price
   when you order. Turn on two-factor sign-in for the account. Then, as Infomaniak's guide shows
   (`https://docs.infomaniak.cloud/getting_started/first_project/connect_project/`): in the
   Manager, the project's user management → download `clouds.yaml` into
   `~/.config/openstack/clouds.yaml`. The storage keys
   (`https://docs.infomaniak.cloud/s3aas/auth/`):

   ```bash
   openstack ec2 credentials create --os-cloud <the cloud's name in clouds.yaml>
   ```

   It prints `access` and `secret`: into your password manager, and into the Keychain (each
   command asks for the value, so it stays out of the shell's history). Then delete
   `~/.config/openstack/clouds.yaml`: it is that project's sign-in (its user, and the password
   if the file holds one), the backup never reads it, and the Manager gives it again when the
   keys are to be replaced. If you keep it, it is one more thing a lost laptop leaks
   ([incident-response.md](./incident-response.md), "Command-line sign-ins on a lost laptop").

   ```bash
   security add-generic-password -U -a "$USER" -s tourenbuddy-backup-s3-access-key -w
   security add-generic-password -U -a "$USER" -s tourenbuddy-backup-s3-secret-key -w
   ```

   The bucket, its 30-day rule, and both read back (AWS CLI 2.13 or newer: an older one ignores
   `AWS_ENDPOINT_URL` and asks Amazon). The last `get` must answer `NoSuchBucketPolicy`: no policy
   opens the bucket.

   ```bash
   export AWS_ACCESS_KEY_ID=$(security find-generic-password -a "$USER" -s tourenbuddy-backup-s3-access-key -w)
   export AWS_SECRET_ACCESS_KEY=$(security find-generic-password -a "$USER" -s tourenbuddy-backup-s3-secret-key -w)
   export AWS_DEFAULT_REGION=gva2
   export AWS_ENDPOINT_URL=https://s3.gva2.infomaniak.cloud
   aws s3 mb s3://tourenbuddy-backup
   aws s3api put-bucket-lifecycle-configuration --bucket tourenbuddy-backup --lifecycle-configuration \
     '{"Rules":[{"ID":"delete-after-30-days","Filter":{"Prefix":""},"Status":"Enabled","Expiration":{"Days":30}}]}'
   aws s3api get-bucket-lifecycle-configuration --bucket tourenbuddy-backup
   aws s3api get-bucket-policy --bucket tourenbuddy-backup
   unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_DEFAULT_REGION AWS_ENDPOINT_URL
   ```

   The rule is the second net: the script deletes files older than 30 days with every run, the
   rule does it when the Mac stays off. The privacy policy promises those 30 days.

5. **The database password**, into the Keychain as well (the production database's password, as
   for `supabase db push --remote`):

   ```bash
   security add-generic-password -U -a "$USER" -s tourenbuddy-backup-db-password -w
   ```

6. **Install.** In the repository: `scripts/db-backup/backup.sh install`. The first time it
   writes `~/.tourenbuddy-backup/config` and stops: fill it in (host, port and user of
   production's **Session pooler** connection string, Supabase dashboard → Connect; the public
   key `age1…` of step 3; the bucket's name). No secret goes into that file. Run `install` again:
   it copies the script next to the config and has launchd run it daily at 12:30, or at the next
   wake if the Mac slept then. A Mac that is switched off makes no backup that day. After a
   change to the script in the repository, run `install` again.
7. **Try it.** `~/.tourenbuddy-backup/backup.sh`. It ends with `Done: tourenbuddy-….sql.gz.age`;
   anything else says what failed, stores nothing and shows a notification
   (`docs/incident-response.md`, "Restore the database", the table). macOS may ask once whether
   `security` may read the Keychain items: Always Allow.
8. **Restore it once**: `docs/incident-response.md`, "Restore the database", "Into the local
   stack". A backup counts only after that. Write the date into `docs/security.md`, O2.
9. **Switch the check on.** `.github/workflows/backup-check.yml` asks the Worker once a day how
   old the newest backup is, and GitHub mails you past three days. It needs the health check's
   secret (above). `gh workflow run backup-check.yml`, then `gh run watch`: it passes and prints
   the age. Then `gh variable set DB_BACKUP --body true`; `--body false` stops it again.

Not in a backup: the schema (the migrations), the files in Storage (attachments, tracks,
pictures) and the Vault secrets. To stop the daily run: `scripts/db-backup/backup.sh uninstall`.

### Expo (EAS)

```sh
npx eas-cli@latest login
npx eas-cli@latest init
```

`init` creates the project on expo.dev. The config is dynamic (`app.config.ts`), so add what it
prints yourself, then commit:

```ts
owner: '<expo account>',
extra: { eas: { projectId: '<project id>' } },
```

Store the backend for builds made on EAS (the `production` and `development` environments):

```sh
npx eas-cli env:create --environment production --name EXPO_PUBLIC_SUPABASE_URL --value <url> --visibility plaintext
npx eas-cli env:create --environment production --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <anon key> --visibility plaintext
npx eas-cli env:create --environment production --name EXPO_PUBLIC_NOTIFY_HOOK_URL --value <worker url> --visibility plaintext
```

Repeat with `--environment development` for development builds. The `preview` environment holds the
UAT backend's values, for the `uat` and `preview` profiles ("UAT apps", step 1). The anon key ships
inside every app, so it is not a secret.

### App Store Connect

1. Users and Access → Integrations → App Store Connect API: create a key with the App Manager role.
2. `npx eas-cli credentials --platform ios`, profile `production`: let EAS register the bundle id
   `ch.tourenbuddy.app`, create the distribution certificate and provisioning profile, and add the
   API key for submissions. App Store Connect offers only registered bundle ids, so this comes
   before the app.
3. Create the app: bundle id `ch.tourenbuddy.app`, name TourenBuddy, primary language German.
   Pricing and Availability: free, **Switzerland only**. The legal pages follow the Swiss FADP
   alone; any EU or EEA country (Liechtenstein too) brings in the GDPR and an EEA representative.
4. Add the app's Apple ID (App Information → Apple ID) to `eas.json`:
   `"submit": { "production": { "ios": { "bundleIdentifier": "ch.tourenbuddy.app", "ascAppId": "<Apple ID>" } } }`.
   Without the bundle id (Android: `applicationId`), `eas submit` looks for the dev app's
   credentials: it does not read the build profile's `APP_VARIANT`.

### UAT apps

"UAT TourenBuddy" (`ch.tourenbuddy.app.uat`, #130) is an app of its own beside the store app, on the
UAT backend: TestFlight and Play's internal testing get it, never the stores. Links and passkeys use
`uat.tourenbuddy.ch`, the update gate reads `https://uat.tourenbuddy.ch/app-config.json`, and
Profile shows the build number behind the version (`1.9.0 (12)`). A test account of production does
not exist there. Two EAS profiles build it, both from the EAS environment `preview`: `uat` for the
test tracks, `preview` as an APK to install directly.

Set up once "UAT backend" works and the pull request with the UAT apps is merged and on UAT (the
database must know the app id, and Apple reads the association file from there):

1. **Backend values**, the UAT project's and the UAT Worker's, never production's:

   ```sh
   npx eas-cli@latest env:set --environment preview --name EXPO_PUBLIC_SUPABASE_URL --value <UAT url> --visibility plaintext
   npx eas-cli@latest env:set --environment preview --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <UAT anon key> --visibility plaintext
   npx eas-cli@latest env:set --environment preview --name EXPO_PUBLIC_NOTIFY_HOOK_URL --value <UAT worker url> --visibility plaintext
   npx eas-cli@latest env:list --environment preview
   ```

2. **Firebase:** the same project → Project settings → Your apps → Add app → Android, package
   `ch.tourenbuddy.app.uat`. Download the new `google-services.json` (it lists all three apps) and
   replace the old one everywhere: the Mac's project root, the EAS file variable and the GitHub
   secret ("Android (later)", step 2). With the old file, the UAT build fails with "No matching
   client found".
3. **iOS:**
   1. developer.apple.com → Certificates, Identifiers & Profiles → Identifiers → + → App IDs → App:
      explicit bundle id `ch.tourenbuddy.app.uat`, capabilities Associated Domains and Push
      Notifications. Then, on the Mac after `npm ci`, `npx eas-cli@latest credentials --platform ios`,
      profile `uat`: EAS creates the provisioning profile. Use the existing distribution certificate
      and App Store Connect API key.
   2. App Store Connect → Apps → New App: bundle id `ch.tourenbuddy.app.uat`, name
      `TourenBuddy UAT` (names are unique across the store), SKU the bundle id, primary language
      German. Nothing else:
      it is never submitted for review.
   3. Its Apple ID (App Information) goes into `eas.json`, `submit.uat`:
      `"ios": { "bundleIdentifier": "ch.tourenbuddy.app.uat", "ascAppId": "<Apple ID>" }`.
   4. TestFlight → Internal Testing: a group with automatic distribution. Internal testers are users
      of the App Store Connect team and need no review. For anyone else an external group: Apple
      reviews the first build of each version, and needs a UAT account to sign in with.
4. **Push**, in `services/email-hook`. The Apple key is the team's, so it is production's; without
   its `.p8` file, create a second one (Apple allows two). The Firebase key is a new one:

   ```sh
   npx wrangler@latest secret put APNS_KEY_ID --env uat
   npx wrangler@latest secret put APNS_TEAM_ID --env uat
   npx wrangler@latest secret put APNS_PRIVATE_KEY --env uat < <the .p8 file>
   npx wrangler@latest secret put FCM_SERVICE_ACCOUNT --env uat < <the service account JSON>
   ```

5. **Android:**
   1. Play Console → Create app: `TourenBuddy UAT`, free. It stays in internal testing (up to 100
      testers, no review, no 12-tester rule). Google's 14-day closed test counts for the **store
      app** only, so that one keeps its closed track.
   2. Users and permissions → the service account of "Android (later)", step 3: give it release
      rights for this app too.
   3. `npx eas-cli@latest credentials --platform android`, profile `uat`: a new upload keystore, and
      the same service account key for submissions.
   4. The first bundle goes up by hand (Google's rule): build it as below, then Internal testing →
      Create new release → upload it. Add the testers' list and open its opt-in link.
   5. **App Links:** App integrity → App signing shows the SHA-256 of every app signing key (Google
      signs with a classical and a post-quantum one) and of the upload key. All of them belong in the
      app's entry in `public/.well-known/assetlinks.json`; without them links open the browser.

**Build and send:** `candidate.yml` does it after a merge ("Release flow", step 4). Without an open
release pull request, or to try something out, by hand from an up-to-date `main` (the iOS build counts
against the 15 a month on EAS; with `--local`, as on Android, it does not):

```sh
npx eas-cli@latest build --platform ios --profile uat --auto-submit
GOOGLE_SERVICES_JSON="$PWD/google-services.json" npx eas-cli@latest build --platform android --profile uat --local --output uat.aab
npx eas-cli@latest submit --platform android --profile uat --path uat.aab
```

**Check** on a phone, next to the store app: Profile shows a build number; a code signs in with a UAT
account; a friend request arrives as a push, and tapping it opens it in the UAT app; the link in its
email opens the UAT app; on iOS, a passkey can be added and signs in.

### Public pages on tourenbuddy.ch

Each release deploys `public/`: the privacy policy, terms of use,
imprint and account deletion, in English at the root and in German under `/de/`
(`/privacy`, `/de/privacy`, …), one stylesheet (`/legal.css`), `/app-config.json`, and
`/.well-known/security.txt` (where to report a vulnerability: `feedback@tourenbuddy.ch`, the
contact of the imprint; renew its `Expires` date before 2027-12-23). `public/_headers` sets the
security headers of every page and of the web app (HTTPS only, no framing, no plugins; a script
rule in report-only mode until it is enforced: `docs/security.md`, O1).

Before the first store submission:

1. **Legal review.** Have the privacy policy, terms and deletion page reviewed (Swiss FADP)
   and update `Last updated` / `Stand` on every page changed. The texts follow #346 section 9.
   The app shows the privacy policy, terms and imprint itself (Profile → About), word for word
   from the locales' `about.*`: change a sentence in both places; `about-content.test.ts` fails
   until they match.
2. **Imprint.** Replace the bracketed name and address in `public/imprint/index.html` and
   `public/de/imprint/index.html`, and put the same lines (name, street and number, postcode and
   place) into `OPERATOR` in `src/features/user/presentation/about-pages.tsx`; until then the app's
   imprint leaves its "operated by" lines out.
3. **Store listings.** Use these URLs:

   | Field                    | URL                                                      |
   | ------------------------ | -------------------------------------------------------- |
   | App Store privacy policy | `https://tourenbuddy.ch/privacy`                         |
   | Support URL              | `https://tourenbuddy.ch/imprint` (German: `/de/imprint`) |

   App Store Connect takes only an https Support URL, no `mailto:`. The imprint has the
   contact email (`feedback@tourenbuddy.ch`).

   Screenshots: iPhone 6.1"/6.3" slot, 1206×2622 (the reviewer simulator's own size; 1179×2556
   also works). The "Search Results" asset takes 5244×2950, 3840×2560 or 1920×1280. Captions and
   the search asset name no map or route data source (swisstopo, SAC). To make both again:
   `.review-kit/demo-store.sh`, shots with `sim shot name=store/final-<key> hires=true`, then
   `.review-kit/store-frames.py` (its header). The app is iPhone only
   (`supportsTablet: false` in `app.config.ts`), so App Store Connect asks for no iPad
   screenshots. Turning iPad on later needs 13" iPad screenshots (2064×2752); Apple does not let a
   released app drop iPad again.

4. **App Privacy** (App Store Connect → App Privacy). Privacy Choices URL (optional):
   `https://tourenbuddy.ch/account-deletion`. "Do you or your third-party partners collect data
   from this app?" Yes. Select exactly the types in `ios.privacyManifests` (`app.config.ts`), so
   the label matches the manifest in the build:

   | Category     | Type               | In the app                                                  |
   | ------------ | ------------------ | ---------------------------------------------------------------- |
   | Contact Info | Name               | profile name                                                |
   | Contact Info | Email Address      | account                                                     |
   | Contact Info | Phone Number       | optional, confirmed by SMS                                  |
   | Contacts     | Contacts           | contacts added or imported                                  |
   | User Content | Photos or Videos   | photos attached to tours, profile picture                   |
   | User Content | Other User Content | tours, GPX, notes, PDFs, free days, calendar links, reports |
   | Identifiers  | Device ID          | push token per device                                       |

   For each: purpose **App Functionality** only, **linked** to the user, **not** used for
   tracking. Left out on purpose: Location (stays on the device, never stored; tour places are
   user content), Diagnostics and Usage Data (no crash reporting or analytics; app version and
   device kind on the push token serve delivery only), Search History (map search goes straight
   to swisstopo, answered in real time), Customer Support (feedback is a `mailto:`). Supabase,
   Cloudflare, Brevo, Twilio and Infomaniak (the encrypted backup) process data for us, so they
   count as us, not as third-party partners. Tour recommendations (#88, `docs/recommendations.md`) send the places of the user's
   open tours (goals and starts; the end of a ski tour, a flight or a bike ride too), as saved
   (not rounded: planned objectives, not where the user is; owner, O-15), with their heights to
   Open-Meteo when the app opens, at most every 6 hours, and those of friends' tours when the user
   opens the Friends list or one of their tours; Open-Meteo keeps them in its server logs
   for up to 90 days, not linked to the user. The SLF bulletin and SLF's snow depth map are loaded
   whole and learn nothing, as are AlpineMeteo's snow station readings, used for stations outside
   Switzerland (`alpinemeteo.com`, Stefan Moosbrugger, Austria; #88 follow-up, 2026-12-21): they see
   the device's IP address only. SLF's snow station readings come whole through the Worker
   (`/snow/study-plot/*`, 2026-12-22), so SLF sees only Cloudflare;
   swisstopo is asked for a tour's postal code for the MeteoSwiss link. No new
   data type: tour places are already declared as Other User Content. The user's own
   recommendation limits (Profile → Recommendations) are stored on the profile, as the pace: app
   settings, no data type of their own (the privacy policy names them). Finding friends by phone
   number counts how many numbers an account has looked up today (`phone_lookup_usage`, #100: one
   count per account, never the numbers, deleted with the account), so nobody can test whole number
   ranges: abuse prevention inside App Functionality, no data type of its own. Decide before submitting
   whether Open-Meteo's logs make it a third-party partner for that type (then add "Not linked to
   you" for Other User Content). The listing then shows "Data Linked to You" and "Data Not Used to Track You".

   When the app starts collecting or sending anything new (a data type, a permission, an SDK, a
   third-party service), update in the same pull request: this table, the manifest, the privacy
   policy (`public/privacy`, `public/de/privacy`, `about.*` in the locales), and App Store Connect.

**Universal Links.** `/.well-known/apple-app-site-association` lists both iOS apps for every path
except the public pages, so a notification link (`https://tourenbuddy.ch/?notification=…`) opens
the app and the legal pages open in Safari. Development builds read the file from the domain
(`?mode=developer`); store builds read it through Apple's CDN, which can take a day after a change.

**Update gate.** `app-config.json` holds the oldest app version each platform still supports.
Raise `min_supported_ios` (and set `ios_store_url` once the listing exists) to send older apps to
the store; Pages caches it for five minutes. Backend changes stay
expand-then-contract until the minimum passes every app that uses the old shape. Until the apex
serves `/app-config.json`, the request fails and the gate stays open: deploy `public/` before the
first store build, or no app can be held back. The
gate blocks only while the device is online (app-update: being offline never blocks): an app below
the minimum keeps working offline and may queue writes in the old shape, which replay once it is
updated. So a minimum raised for a breaking backend change still needs the old shape accepted until
those queues drain, or the replays dead-letter.

### Supabase auth: passwords and passkeys

The auth settings live in `supabase/config.toml` for the local stack and in the dashboard for the
hosted project. The Vue repository's change `unconfirmed-accounts-hold-no-password` brought them
with a migration (`20261108120000_unconfirmed_accounts_hold_no_password.sql`).

1. **The migration first, if `supabase migration list --remote` shows it pending** (it fixes the
   live backend, whatever this app does): run the audit query from that change's design in the
   dashboard's SQL editor and look at the list, then `supabase db push --remote`, and right after it, in
   Authentication → Sign In / Providers → Email, turn on **Confirm email**. The migration keeps
   every unconfirmed account without a password and drops the passwords that exist (no client ever
   set one; every account keeps signing in with a code).
2. Same page: **Minimum password length** 8, **Password requirements** "Lowercase, uppercase
   letters, digits and symbols", and **Secure password change** on (the Vue change
   `add-native-backend`): a password set on a session older than a day then needs a code. The app
   checks the same length and characters before it sends a password (`passwordProblem`). **Email
   OTP expiration** `900`: the code mails say fifteen minutes. On the page above it, **Allow
   anonymous sign-ins** off: no app uses them. What the hosted project says (all three `false`; the
   health check asks the same). The key is the public one the apps carry: Settings → API Keys, the
   publishable key or the legacy `anon` key, without the angle brackets. An answer with a `message`
   in place of the three values means the key was refused:

   ```sh
   curl -s "https://<project>.supabase.co/auth/v1/settings" -H "apikey: <anon key>" |
     jq 'if .external then {mailer_autoconfirm, phone_autoconfirm, anonymous: .external.anonymous_users} else . end'
   ```

3. Authentication → Passkeys: on, display name `TourenBuddy`, relying party ID `tourenbuddy.ch`,
   origins `https://tourenbuddy.ch, https://test.tourenbuddy.ch`. Never change the relying party
   ID once someone has a passkey: every passkey would stop working.
4. **Association file:** put the Apple Team ID (developer.apple.com → Membership) in place of
   `TEAMID` in `public/.well-known/apple-app-site-association`, and as `ios.appleTeamId` in
   `app.config.ts`: without it a Simulator build carries no team and never matches the file. The
   apex `tourenbuddy.ch` serves it from `public/`: add the apex as a custom domain of the
   `tourenbuddy-native` Pages project. Until the first release deploys `public/`, deploy it by hand:
   `npx wrangler pages deploy public --project-name tourenbuddy-native --branch main`. Check:
   `curl -i https://tourenbuddy.ch/.well-known/apple-app-site-association` answers 200 with
   `content-type: application/json`, without a redirect. The app ids need the Associated Domains
   capability: EAS turns it on for store builds, Xcode's automatic signing for development builds
   on a device.
5. **Accounts with a password from the dashboard** (App Review, testers): Authentication → Users →
   Create user with **Auto Confirm User** on still leaves the account without a password. GoTrue
   writes the row unconfirmed first, and the migration's trigger empties the password before the
   confirmation lands. Sign-in then fails with "wrong email or password". Once the account is
   confirmed, set the password again in the SQL editor; the trigger lets it through now:

   ```sql
   -- Sets a new random password for one confirmed account and prints it once.
   with p as materialized (
     select 'Tb!' || encode(extensions.gen_random_bytes(10), 'hex') || 'Xq9' as pw
   )
   update auth.users u
   set encrypted_password = extensions.crypt(p.pw, extensions.gen_salt('bf')), updated_at = now()
   from p
   where u.email = '<email>' and u.email_confirmed_at is not null
   returning u.email, u.encrypted_password <> '' as has_password, p.pw as password;
   ```

   No row: wrong email, or the email is not confirmed (Auto Confirm was off). Then delete the user and
   create it again with Auto Confirm on. The script creates no profile: the tester enters a name
   in the app.

Builds with the password screens reach testers only after step 1.

### Phone codes in the user's language

Until this is set up, Supabase texts the phone code itself, in the one language its SMS settings
hold (German). The Worker's Send SMS hook (`POST /sms`, #91) texts it in the language the user's
app runs in, German or English, through Twilio. Setup, check and rollback:
[`services/email-hook/SETUP-SMS.md`](../services/email-hook/SETUP-SMS.md) (Twilio values, the
Worker's secrets and deploy, the hook in the dashboard). Turning the hook off rolls it back.

### Turn on store builds

Only once App Store Connect is set up: before that, a release would build and then fail to submit.
Create a robot token on expo.dev (Account settings → Access tokens) and add it as the repository
secret `EXPO_TOKEN`. The next release builds and submits the iOS app.

## Version and build numbers

- Version: `package.json` → `app.config.ts`, bumped by release-please. The web app shows the same
  version (Profile).
- Build numbers: stored on EAS and raised per build. `npx eas-cli build:version:get` shows them,
  `build:version:set` corrects them (for example after a manual upload).

## Android (later)

Not released yet. Day-to-day testing on the emulator and a phone: README, "Android". Before the
first Android release, in this order:

1. **Developer account:** register on the Play Console (one-time USD 25, identity check). A
   **personal** account created after 2023-11-13 gets production access only after a closed test:
   at least 12 testers opted in for the 14 days before you apply (Dashboard → Apply for
   production). An **organization** account (needs a D-U-N-S number) skips the test. With a
   personal account, plan those two weeks into the first release.
2. **Push:** a Firebase project with the three Android apps (`ch.tourenbuddy.app`,
   `ch.tourenbuddy.app.uat`, `ch.tourenbuddy.app.dev`); its `google-services.json` (without it Android gets no push token).
   The repository is public, so the file stays out of git (`.gitignore`): Mac builds read it from
   the project root, EAS builds from the file variable `GOOGLE_SERVICES_JSON` (expo.dev → the
   project → Environment variables → Add: type File, visibility Secret, the file uploaded, every
   environment). Release builds run locally on the GitHub runner, which gets no Secret variables
   from EAS: add the file's contents as the repository secret `GOOGLE_SERVICES_JSON` too
   (`gh secret set GOOGLE_SERVICES_JSON < google-services.json`).
   The Worker secret `FCM_SERVICE_ACCOUNT` (`services/email-hook`, `npx wrangler secret put`); the
   review kit's local Worker takes the same key from `.review-kit/fcm-service-account.json`.
3. **Google Play:**
   1. Create the app in the Play Console (package `ch.tourenbuddy.app`), free, available in
      Switzerland only (as on the App Store).
   2. Google Cloud: a service account with a JSON key; in the Play Console (Users and permissions)
      invite it with release rights for the app.
   3. `npx eas-cli credentials --platform android`, profile `production`: let EAS generate the
      upload keystore, and upload the service account key for
      submissions.
   4. Google Play accepts API uploads only after a first manual one. Build on the Mac (EAS's free
      workers time out, see the release flow; a local build gets the Firebase file only through
      the variable):
      `GOOGLE_SERVICES_JSON="$PWD/google-services.json" npx eas-cli build --platform android --profile production --local --output tourenbuddy.aab`,
      then upload `tourenbuddy.aab` to Internal testing in the Play Console.
4. **App Links:** copy the app signing key's SHA-256 from Play Console → Test and release → App
   integrity → App signing into `public/.well-known/assetlinks.json`. Add the upload key's SHA-256
   from the same page too, so builds signed with it open links as well:

   ```json
   [
     {
       "relation": ["delegate_permission/common.handle_all_urls"],
       "target": {
         "namespace": "android_app",
         "package_name": "ch.tourenbuddy.app",
         "sha256_cert_fingerprints": ["<app signing SHA-256>", "<upload SHA-256>"]
       }
     }
   ]
   ```

   and give it `Content-Type: application/json` in `public/_headers`.

5. **App content** (Play Console → Policy and programs → App content):

   - Privacy policy: `https://tourenbuddy.ch/privacy`.
   - App access: sign-in required. Give a review account with a password ("Supabase auth",
     step 5) and the steps to sign in.
   - Ads: none. Government app, financial features, health: none.
   - Content rating: the IARC questionnaire; users share tours and contact details with friends.
   - Target audience: age groups 13 and over only; a younger group brings in the Families policy.

   **Data safety**, the counterpart of App Privacy. "Does your app collect or share any of the
   required user data types?" Yes. "Is all of the user data collected by your app encrypted in
   transit?" Yes (HTTPS only). Account creation: email and password or code; account deletion URL
   `https://tourenbuddy.ch/account-deletion`, and deletion in the app (Profile). The types:

   | Category            | Type                         | In the app                                       | Optional |
   | ------------------- | ---------------------------- | ------------------------------------------------ | -------- |
   | Personal info       | Name                         | profile name                                     | no       |
   | Personal info       | Email address                | account                                          | no       |
   | Personal info       | Phone number                 | confirmed by SMS                                 | yes      |
   | Contacts            | Contacts                     | contacts added or imported                       | yes      |
   | Photos and videos   | Photos                       | photos attached to tours, profile picture        | yes      |
   | Files and docs      | Files and docs               | GPX tracks and PDFs attached to tours            | yes      |
   | App activity        | Other user-generated content | tours, notes, free days, calendar links, reports | no       |
   | Device or other IDs | Device or other IDs          | push token per device                            | yes      |

   For each: collected, **not shared** (Supabase, Cloudflare, Brevo, Twilio, Infomaniak and
   Google's push service process data for us, which Google does not count as sharing), not processed
   ephemerally, purpose **App functionality** (name and email also **Account management**). Left
   out, as on iOS: Location (stays on the device: "My location" asks Google Play services' fused
   location provider, the system location service, as Core Location does on iOS), App info and
   performance (no crash reporting or analytics). Decide before submitting: Google counts all data that leaves the device as
   collected, so map search sent to swisstopo may need App activity → In-app search history
   (processed ephemerally, not shared), where Apple's real-time exemption left it out. Likewise
   the tour goals sent to Open-Meteo for recommendations (#88): Open-Meteo is its own controller,
   not our processor, so Other user-generated content may need **shared: yes**.

   Keep this table in step with the App Privacy table and the privacy policy: a change to one
   changes all three.

6. **Store listing** (Play Console → Main store listing): name TourenBuddy, a short
   description (80 characters) and a full one, German as the default language and English as a
   translation; the app icon (512×512 PNG), a feature graphic (1024×500) and 2 to 8 phone
   screenshots (portrait, at least 1080 px wide). Store settings: contact email
   `feedback@tourenbuddy.ch`, website `https://tourenbuddy.ch`. Once the listing is live, set
   `android_store_url` (and `min_supported_android` when needed) in `public/app-config.json`.
7. **Build check:** the Android job of `native-build.yml` builds the release APK on pull requests
   ("Checks on pull requests"), restored from commit d066a19 (2026-12-14).

### Test on a phone before the Play Store

Two builds, the first against the UAT backend, the second against production (release builds refuse
plain `http://`, so never the local stack). They are separate apps, as is the development build, so
all stay installed. The preview APK and the UAT app from Play are the same app signed with different
keys (upload key, app signing key): uninstall one before installing the other.

1. **Preview APK**, for a change before it ships, built on the Mac (Android Studio's SDK and JDK;
   EAS's free workers stop a release build after 45 minutes, see the release flow):
   `GOOGLE_SERVICES_JSON="$PWD/google-services.json" npx eas-cli build --platform android --profile preview --local --output tourenbuddy.apk`.
   The `preview` profile builds the UAT app ("UAT apps") as an APK instead of the store's `.aab`.
   Install it with `adb install tourenbuddy.apk`.
2. **Play internal testing**, the build users get: the release's `.aab`, signed again by Google.
   Play Console → Test and release → Internal testing → Testers: add a list with your Google
   account, open the opt-in link on the phone, then install TourenBuddy from the Play Store.

On either, what only a phone shows:

- Sign in with a code from the real inbox; restart the phone and open the app: still signed in
  (Keystore).
- Map tiles, My location outdoors, an offline map downloaded at home and shown in flight mode.
- A photo from the camera and one from the photo picker attached to a tour.
- A push notification (step 2) arrives, and tapping it opens what it is about.
- A `https://tourenbuddy.ch/?notification=…` link from Mail opens the app (the UAT app:
  `https://uat.tourenbuddy.ch/…`); a legal page opens in the browser (step 4).
- The back gesture shows the predictive back preview and closes a sheet before leaving the screen.

### From internal testing to production

1. **Internal testing:** open the draft release a release submitted → Edit → Review release →
   Start rollout. Testers get it from the Play Store within minutes; check it as above. Google
   accepts only drafts while the app itself is a draft; once the Play Console no longer shows it as
   one, `releaseStatus: completed` in `eas.json` rolls each release out to testers on its own, as
   TestFlight does.
2. **Closed testing** (personal account, before the first production release only): create a
   closed track, add at least 12 testers, promote the release to it from Internal testing, and keep
   them opted in for 14 days. Then Dashboard → Apply for production.
3. **Production:** Internal testing → Promote release → Production, countries Switzerland, a staged
   rollout percentage, then Send for review. Google reviews every release; the first one takes
   longest. Raise the rollout to 100 % in the Play Console once no crash reports or feedback come
   in.
