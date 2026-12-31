# Go-live: risk assessment (#100, pull request #129)

From the merge to the release, in this order. Each step has its check; stop at one that fails. A
merge alone changes nothing for users: the website and the apps go out with the release (step 6),
the database and the Worker by hand (steps 2 and 3). Every step works with the apps already in the
stores, so none needs a maintenance window. Commands run on the Mac, in the **main checkout** (the
only one linked to production). Delete this page when every box is ticked.

## 0. Before the merge: dashboards only

- [ ] **Sign-in settings** are as [publishing.md](./publishing.md), "Supabase auth", step 2, says.
      Check: its command answers `false` three times. Then sign in once with an address that has no
      account: the code arrives and works.
- [ ] **Mailed codes live 15 minutes.** The mail first, then the setting, so no mail promises more
      than is true:
  1. Brevo → Transactional → Templates → `otp_en`, then `otp_de`: replace the HTML with
     `services/email-hook/templates/otp_en.html` / `otp_de.html` of this branch, the plain text
     with the `.txt` beside it. Save and keep both active; their numbers stay the same.
  2. Supabase → Authentication → Sign In / Providers → Email → **Email OTP expiration**: `900`.
  3. Check: ask for a code. The mail says fifteen minutes and the code works; one older than 15
     minutes answers "wrong or has expired". Way back: `3600`, and the old sentence.
- [ ] **Forged mail, first half:** [feedback-email.md](./feedback-email.md), section 4, steps 1 and
      2 (reports on, look at one real mail of each kind).

## 1. Merge

- [ ] The pull request's checks are green; squash-merge it.
- [ ] `git switch main && git pull && npm install`

## 2. Database, right after the merge

This closes most of what the assessment found. Don't leave it for later.

- [ ] Five migrations wait, and no others: in `supabase migration list --remote`, only
      `20261223080000`, `20261227090000`, `20261228090000`, `20261229090000` and
      `20261229150000` have no entry under Remote.
- [ ] A copy of the data, outside the repository (it holds users' data; step 7 deletes it):

  ```sh
  mkdir -m 700 ~/tourenbuddy-before-129
  supabase db dump --remote -f ~/tourenbuddy-before-129/schema.sql
  supabase db dump --remote --data-only -f ~/tourenbuddy-before-129/data.sql
  ls -lh ~/tourenbuddy-before-129     # neither file is empty
  ```

- [ ] No row breaks the new limits. SQL Editor, every count `0`. **Not `0`: don't push yet.** The
      push would work, but its owner could no longer change that row, not even mark the tour as
      done. Correct the row first (an impossible elevation: `null`):

  ```sql
  select 'names' as what, count(*) from public.user_profile
   where greatest(length(first_name), length(last_name)) > 200
  union all select 'contacts', count(*) from public.contacts
   where greatest(length(first_name), length(last_name), length(display_name)) > 500
  union all select 'tours', count(*) from public.tours
   where greatest(length(description), length(notes), length(equipment)) > 50000
      or greatest(length(goal_name), length(start_point_name), length(end_point_name)) > 500
  union all select 'elevations', count(*) from public.tours
   where not (elevation between 0 and 5000 and start_point_elevation between 0 and 5000
              and end_point_elevation between 0 and 5000)
  union all select 'free days', count(*) from public.user_availability
   where not tour_types <@ array['skiing', 'snowboarding', 'skitour', 'splitboarding',
     'ski-mountaineering', 'paragliding', 'hiking', 'mountaineering', 'climbing',
     'mountain-biking', 'trailrunning'];
  ```

- [ ] `supabase db push --remote --dry-run` names the same five, then `supabase db push --remote`.
  - A warning that `tour_partners` holds partners who are not the owner's contacts: the push went
    through; the query to look at them is in the warning. One that a table "holds rows that break"
    or "above its size limit": the same, for the counts above.
  - Check: `supabase migration list --remote` shows every migration on both sides. On
    `https://tourenbuddy.ch`: contacts load, a contact saves, a tour saves.
  - Way back: there is no command for it. If a migration fails, the push stops: keep the message,
    never edit the file, fix it in a new one (AGENTS.md, "Database and Worker").

## 3. Worker

- [ ] The secret for the health check, then the deploy:

  ```sh
  openssl rand -base64 32             # copy it; step 4 needs it again
  cd services/email-hook && npm ci
  npx wrangler@latest secret put HEALTH_SECRET
  npx wrangler@latest deploy
  ```

  - Check: a sign-in code still arrives. Way back: `npx wrangler@latest rollback`.

## 4. Health check

- [ ] `gh secret set HEALTH_SECRET` (the same value), `gh workflow run health.yml`, `gh run watch`:
      all four steps are green. Not green: [incident-response.md](./incident-response.md), "The
      health check failed".
- [ ] The mail and the schedule: [publishing.md](./publishing.md), "Health check", steps 5 and 6
      (`gh variable set HEALTH_CHECK --body true`).

## 5. Twilio key

- [ ] [SETUP-SMS.md](../services/email-hook/SETUP-SMS.md), "An API key in place of the Auth Token".
      Check: a phone code arrives. Until this is done, the Worker keeps using the Auth Token.

## 6. Release

- [ ] The in-app note, in a pull request of its own: [release-notes.md](./release-notes.md), "At
      release".
- [ ] Build and test a candidate, then merge the release pull request and approve the run
      ([publishing.md](./publishing.md), "Release flow"): it deploys the website and builds both apps. App Privacy and Data safety stay as they are.
- [ ] Website: `curl -sI https://tourenbuddy.ch/ | grep -i strict-transport` prints a line, and
      `https://tourenbuddy.ch/privacy` is dated 28 December 2026.
- [ ] TestFlight and Android closed testing, on a phone: sign in with a code, the map opens, a tour
      saves.

## 7. Backup, once the release is live

Not earlier: the release carries the privacy text that names the backup.

- [ ] [publishing.md](./publishing.md), "Database backup", with the restore drill.
- [ ] Then delete the copy from step 2: `rm -r ~/tourenbuddy-before-129`.

## 8. Forged mail, second half

- [ ] About a week after step 0: [feedback-email.md](./feedback-email.md), section 4, steps 3 to 5
      (`p=quarantine`).

What is left after that has no order and no deadline: [security.md](./security.md), "Open".
