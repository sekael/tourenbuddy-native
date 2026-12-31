# Incident response

For the owner, alone, when something is wrong: a credential leaked, a user sees another user's
data, somebody abuses the service, or a supplier account is no longer yours.

## Do this first

1. **Write down the time (UTC) and what you know**, in a new private note. Every later step adds a
   line: what you did, when, what you saw. The authorities and the users will ask.
2. **Keep the evidence before you change anything**: [Keep the evidence](#keep-the-evidence).
   Supabase keeps its logs for one day. Ten minutes, not an hour.
3. **Stop it getting worse** with the smallest switch that does: [Switches](#switches). A leaked
   credential: replace it now, [Credentials](#credentials).
4. **Find the case** and follow it: [A credential leaked](#a-a-credential-leaked) ·
   [A user saw another user's data](#b-a-user-saw-another-users-data) ·
   [Abuse in progress](#c-abuse-in-progress) ·
   [A supplier account is taken over or lost](#d-a-supplier-account-is-taken-over-or-lost) ·
   [The health check failed](#e-the-health-check-failed). Lost or damaged rows:
   [Restore the database](#restore-the-database).
5. **Decide who must be told, and by when**: [Who to tell](#who-to-tell). The clock starts when you
   know personal data was affected, not when you have finished.

Not sure it is an incident? Treat it as one until step 2 is done. Keeping evidence costs nothing.

Background on what protects the data: [security.md](./security.md). A report from outside arrives
at `feedback@tourenbuddy.ch` or as a private report on GitHub ([SECURITY.md](../SECURITY.md)):
answer it within two working days, even if only to say you are looking.

## How an incident shows up

- A mail to `feedback@tourenbuddy.ch`, a private vulnerability report on GitHub, an app review.
- GitHub: a secret scanning alert, the issue "Vulnerable dependency found", a workflow run you did
  not start, a push you did not make.
- A supplier's mail: a sign-in from a new place, a changed setting, a bill or usage far above
  normal (Twilio SMS, Brevo mails, Cloudflare requests).
- A moderation mail (`docs/moderation.md`) describing something a user should not have seen.
- Sign-in codes that stop arriving, for everybody.
- A mail from GitHub that a run of "Health check" or "Backup check" failed, or the notification
  "TourenBuddy backup failed" on the Mac:
  [The health check failed](#e-the-health-check-failed), [Restore the database](#restore-the-database).

## Keep the evidence

Read only. Nothing here changes the system. Save into one folder outside the repository, named by
date.

Console paths on this page follow the suppliers' own documentation as of 2026-12-23. Consoles get
rearranged: if a menu is not where this page says, search the console for the setting's name.

| What | Where | Kept for |
| --- | --- | --- |
| The report itself | The mail with its headers, screenshots the reporter sent | |
| Database API requests: time, status, caller's IP address, address called, user agent | Supabase dashboard → Logs → Logs Explorer. Run the query below, then download the result | **1 day** (Free plan) |
| File downloads (tour attachments, GPX tracks, profile pictures): who asked for a link, who fetched it | Logs Explorer, the third query below | **1 day** (Free plan) |
| Connections to the database with its password | Logs Explorer, the fourth query below. **Only if "Log connections" was on before** (Supabase dashboard → Database → Settings → Log connections; off on a new project, [security.md](./security.md), O8) | **1 day** (Free plan) |
| Sign-ins and sessions | Supabase dashboard → SQL Editor, the queries below; copy the results | Until the session ends |
| Sign-in codes asked for (by mail and by SMS), sign-ins refused | Supabase dashboard → Logs → Auth. Or Logs Explorer: `select timestamp, event_message from auth_logs order by timestamp desc limit 1000` | **1 day** (Free plan) |
| What the Worker did | Cloudflare dashboard → Workers & Pages → `tourenbuddy-email-hook` → Logs. Live: `cd services/email-hook && npx wrangler@latest tail` | 7 days |
| What the database sent to the Worker | SQL Editor: `select id, status_code, error_msg, created from net._http_response order by created desc limit 200;` | Hours |
| Deployments and settings changes | Cloudflare → Manage Account → Audit Logs; Workers & Pages → `tourenbuddy-native` → Deployments | |
| Repository and Actions | `https://github.com/settings/security-log`; the repository's Actions tab; `git log --all --since='7 days ago'` | |
| SMS sent | Twilio console → Monitor → Logs → Messaging | |
| Mails sent | Brevo → Transactional → Logs | |

Logs Explorer, every call of one function, table, view or file in the kept day. Each line holds the
method, the status, the caller's IP address, the address called and the user agent; the fields by
name: `https://supabase.com/docs/guides/observability/log-field-reference`.

The address depends on what was called, and the wrong pattern finds nothing, which reads as
"nobody called it":

- a **function** is called at `/rest/v1/rpc/<name>`: the first query, with the function's name in
  place of `list_blocked_users`;
- a **table or a view** is called at `/rest/v1/<name>`, without `rpc/`: the second query, with its
  name in place of `friend_tours`. It also finds every name that begins the same
  (`friend_tours_…`): read the address in each line;
- a **file** (a tour attachment, a GPX track, a profile picture) is read at
  `/storage/v1/object/…`, never under `/rest/v1/`: the third query, with the bucket
  (`tour-attachments`, `tour-gpx` or `avatars`) and the account id of the file's owner in place
  of the zeros. A file's path begins with its owner's id, so one query finds every file of that
  account. Each download leaves two lines. `POST …/object/sign/…` is a signed-in app asking for a
  link: that line's IP address is the reader's, match it to an account with the sessions query
  below. `GET …/object/sign/…?token=…` is the download, which anybody who holds the link can make
  until it runs out. The apps ask for short links (attachments 5 minutes, tracks 1 hour, pictures
  1 minute), but the lifetime is named by whoever asks, and Supabase sets no upper limit: an
  account that may read a file can ask the API directly for a link that lasts years. Such a link
  keeps returning that file after the account's access has ended (unfriended, blocked, banned),
  until the file's owner deletes or replaces it, or until you end every link (the switch "End
  every download link"). The log does not keep the lifetime asked for. A download with no request
  for a link to the same file in the hour before it was made with a kept link.

```sql
-- A function
select timestamp, event_message
from edge_logs
where event_message like '%/rest/v1/rpc/list_blocked_users%'
order by timestamp desc
limit 1000
```

```sql
-- A table or a view
select timestamp, event_message
from edge_logs
where event_message like '%/rest/v1/friend_tours%'
order by timestamp desc
limit 1000
```

```sql
-- The files of one account in one bucket
select timestamp, event_message
from edge_logs
where event_message like '%/storage/v1/object/%tour-attachments/00000000-0000-0000-0000-000000000000/%'
order by timestamp desc
limit 1000
```

No line although you know a file was opened: the file service keeps a log of its own (Logs →
Storage; in the Logs Explorer the source `storage_logs` in place of `edge_logs`). Search it for
the same path.

```sql
-- Connections to the database. Empty unless "Log connections" was on.
select timestamp, event_message
from postgres_logs
where event_message like '%connection received%'
   or event_message like '%connection authorized%'
order by timestamp desc
limit 1000
```

Supabase's own services connect all the time, as `authenticator`, `supabase_auth_admin`,
`supabase_storage_admin` and others. A connection as `postgres` at a time when you neither ran
the CLI (`supabase db push --remote`, `supabase migration list --remote`) nor had the dashboard's
SQL Editor open is not yours.

Not sure whether it is a function or a table: `select proname from pg_proc where pronamespace = 'public'::regnamespace and
proname = '<name>';` in the SQL Editor answers with a row for a function and with none for a table
or a view.

SQL Editor. The account id is in Authentication → Users:

```sql
-- One account's sessions: when, from where, with what.
select created_at, refreshed_at, ip, user_agent
from auth.sessions where user_id = '00000000-0000-0000-0000-000000000000' order by created_at;

-- Every account that has a session from one address (an address seen in the API log).
select user_id, created_at, user_agent from auth.sessions where ip = '203.0.113.7';

-- Recent sign-in events, where the project records them.
select created_at, ip_address, payload from auth.audit_log_entries order by created_at desc limit 200;
```

## Switches

From the narrowest to the widest. Use the first that stops the harm. Every switch says what stops
working and how to take it back; taking it back is also what you do when it turns out it was not
needed.

| Switch | Where | What stops meanwhile | Shows it worked | Take it back |
| --- | --- | --- | --- | --- |
| **Ban one account** | Supabase dashboard → Authentication → Users → the user's menu → Ban user. Or SQL Editor: `update auth.users set banned_until = now() + interval '100 years' where id = '00000000-0000-0000-0000-000000000000';` (a date, never `'infinity'`: sign-in then fails for that account with a server error) | That account cannot sign in or renew its session. A session it already has keeps working for up to an hour (`jwt_expiry = 3600`) | The user list shows it as banned; its sign-in answers "User is banned" (tried on the local stack) | Same menu → Unban user, or `update auth.users set banned_until = null where id = '00000000-0000-0000-0000-000000000000';` |
| **Close one database function** | A migration with `revoke execute on function public.<name>(<argument types>) from authenticated;` (the exact signature: `select oid::regprocedure from pg_proc where proname = '<name>';`). `supabase migration new close_<name>`, write it, `supabase db reset` locally, then `supabase db push --remote --dry-run` and `supabase db push --remote`. In an emergency push before the merge, and merge the same file right after | The one feature that calls it shows an error or an empty list, in every app | In the app, the feature fails; in the API log the call answers 403 or 404 | A migration that grants it again |
| **Close the files shared with others** | A migration with `drop policy "<name>" on storage.objects;` for each rule that lets somebody other than the owner read a bucket. Their names: `select policyname from pg_policies where schemaname = 'storage' and cmd = 'SELECT';` (today `tour-attachments partner friend select`, `tour-gpx partner friend select`, `avatars connected select` and the two `… suggestion owner select`; the `… owner select` and `…_select_own` rules stay). Written and pushed as "Close one database function" is | Friends and tour partners no longer see an owner's attachments, tracks or profile picture. Every owner keeps their own files. A link handed out before keeps working until it runs out: an hour at most for a link the apps asked for, as long as its holder chose for one asked for directly ([Keep the evidence](#keep-the-evidence)). To end those as well: the next switch | The download you reproduced answers an error; a new link is refused | A migration that creates the rule again: its text is in `supabase/migrations/`, search for the rule's name |
| **End every download link** | Supabase dashboard → Storage → URL signing keys (`https://supabase.com/dashboard/project/_/storage/signing-keys`): rotate the signing key, then revoke the previous one. A file somebody already opened through a link can still come from Supabase's cache: purge the cache of the bucket as well (Supabase's guide "URL signing keys"). From Supabase's documentation, not tried: the local stack has no such page | Every download link handed out so far, the apps' own included: an open app shows a file as unavailable until the tour is opened again, which asks for a new link. An upload in progress at that moment fails and has to be sent again (upload links use the same key). Sign-in and sessions are not touched: they use another key | A link kept from before answers `InvalidJWT`; a file opened in the app loads | Nothing to take back: new links work at once |
| **Stop push and notification mail** | SQL Editor: `delete from vault.secrets where name = 'notify_hook_url';` (`services/email-hook/SETUP-NOTIFICATIONS.md`, "Rollback") | No push, no notification mail. The inbox in the app still fills | `net._http_response` gets no new rows | `select vault.create_secret('<Worker URL>', 'notify_hook_url');` Copy the URL **before** you delete it: `select decrypted_secret from vault.decrypted_secrets where name = 'notify_hook_url';`. Already gone: Cloudflare dashboard → Workers & Pages → `tourenbuddy-email-hook` → Settings → Domains & Routes shows the `workers.dev` address (`https://tourenbuddy-email-hook.<account>.workers.dev`, no path, as `services/email-hook/SETUP-NOTIFICATIONS.md` sets it) |
| **Stop SMS** | Supabase dashboard → Authentication → Sign In / Providers → Phone → off. In Twilio as well: console → Messaging → Settings → Geo Permissions, untick every country | Nobody can add or confirm a phone number, so no new friend connections by number. Existing ones stay | Twilio's message log stops growing | Switch both back on |
| **Text through Supabase instead of the Worker** | Supabase dashboard → Authentication → Hooks → Send SMS hook → off (`services/email-hook/SETUP-SMS.md`, "Rolling back") | Codes come in German only | A phone code arrives | Hook on |
| **Roll the website back** | Cloudflare dashboard → Workers & Pages → `tourenbuddy-native` → Deployments → All deployments → the last good one → ⋯ → Rollback to this deployment | Web users get the older build; the iOS and Android apps are untouched | `https://tourenbuddy.ch`, after a reload: the Profile page's version line shows the older version | Roll forward to the newest deployment the same way, or release |
| **Turn the Worker off** | First both Auth hooks off (Supabase → Authentication → Hooks), so codes fall back to Supabase. Then Cloudflare dashboard → Workers & Pages → `tourenbuddy-email-hook` → Settings → Domains & Routes → `workers.dev` → Disable | Push and notification mail, calendar sync and calendar feeds, account deletion, snow stations on the web, moderation mail. Sign-in mails then come from Supabase's own mail service, which sends only a few an hour: a stopgap | The Worker's URL answers with Cloudflare's error page | Enable in the same place, or `cd services/email-hook && npx wrangler@latest deploy`; then both hooks on |
| **Close the database API** | Supabase dashboard → Integrations → Data API → Enable Data API → off | Every app: no tours, contacts or friends load or save (the apps show what they stored for offline use, and queue changes). Sign-in still works. The Worker's notifications stop too. **Files stay reachable**: this switch closes the database's addresses (`/rest/v1/`) only, attachments, tracks and pictures come from the file service (`/storage/v1/`). For them: Close the files shared with others, or Pause the project | The app shows its offline state; an API call answers an error | Switch on. Queued changes are sent when the apps reconnect |
| **Pause the project** | Supabase dashboard → Project Settings → General → Pause project | Everything, sign-in included | The dashboard shows the project as paused | Resume project on the project's page; it takes a few minutes |

## A. A credential leaked

A key, token or password is somewhere it should not be: a commit, a log, a screenshot, a chat, a
compromised dependency, a lost laptop. Treat it as used.

1. **Evidence** (owner, 5 minutes): where it was exposed and since when (the commit and its time:
   `git log -S'<a few characters of it>' --all`), and who could read it (this repository is
   public: everybody). Screenshot the place. Then [Keep the evidence](#keep-the-evidence) for the
   supplier it belongs to.
2. **Contain = rotate** (owner): find the credential in [Credentials](#credentials) and follow its
   row now. The row says where the new one comes from, where it goes, what stops meanwhile and
   what shows it worked. Do not wait to understand how it leaked.
3. **Remove the exposure** (owner): delete the message, log or file. From git history a secret
   cannot be removed reliably, and forks and caches keep it: the rotation is the fix. Removing it
   from the latest commit is still worth a pull request, so scanners stop reporting it.
4. **Look for use** (owner): the supplier's log for the time between exposure and rotation.
   - Supabase server key: Logs Explorer, calls from addresses that are not Cloudflare's or yours;
     treat every table as read ([whose data](#whose-data-was-read)).
   - Production database password: nothing records its use unless "Log connections" was on
     before it leaked ([Keep the evidence](#keep-the-evidence), the fourth query; switching it
     on now shows only what comes after). With it on: a connection as `postgres` that you did
     not make. With it off, or the day already gone: you cannot know, so treat it as used and
     every table as read ([whose data](#whose-data-was-read)). The UAT database password:
     the same, in the UAT project.
   - Cloudflare token: Audit Logs and the Deployments of `tourenbuddy-native` and
     `tourenbuddy-data`: a deployment you did not make means the website served somebody else's
     code. Roll back ([Switches](#switches)) and treat every web session since then as stolen
     (step 6 of case B).
   - Brevo, Twilio: their logs for sends you did not cause.
   - Notify secret, the two hook secrets: the Worker's log ([Keep the evidence](#keep-the-evidence),
     "What the Worker did", kept 7 days): calls that answered 200 to `/notify/event` (Notify
     secret), `/sms` (SMS hook secret) and `/` (Email hook secret).
     A notify call is yours when the database made it: "What the database sent to the Worker"
     in the same table lists its calls by time, for some hours. Older than that, an inbox row
     written at that time (`public.notifications`, `created_at`) shows the call was yours, but a
     missing row shows nothing: rows go when a friendship ends, a block is set or an account is
     deleted.
     A hook call is yours when the Auth log ("Sign-in codes asked for" in the same table, kept
     1 day) shows a code asked for at that time.
     A call you cannot match counts as the holder's. What it sent (a mail or an SMS, with the
     holder's words in place of a name or a code) shows in Brevo's and Twilio's logs. A push
     leaves no record of its own.
   - Expo token: expo.dev → the project → Builds and Submissions you did not start.
   - GitHub token: the security log, new workflow files, new deploy keys.
5. **Recover**: undo what the holder did (delete rogue deployments, keys, users, webhooks), check
   the credential's "shows it worked", and run the audit once: `node scripts/audit.mjs`.
   **After a database password:** the database keeps no record of what a connection changed. The
   daily backup is the only older copy to compare with
   ([Restore the database](#restore-the-database)). What you can
   still see, and must look at, because each would let the holder back in after the rotation:
   - changed functions, triggers, rules, grants and tables: `supabase db diff --remote` prints
     every difference between production and the repository's migrations. Anything it prints
     that no migration explains is not yours: keep the output, then remove it with a migration;
   - new database users: SQL Editor, `select rolname, rolcanlogin from pg_roles where rolname !~
     '^(pg_|supabase|postgres$|anon$|authenticated$|authenticator$|service_role$|dashboard_user$|pgbouncer$)';`
     expects no row;
   - scheduled jobs: `select jobname, command from cron.job;` expects the four the migrations
     make (`purge-old-notifications`, `terms-acceptances-retention`, `tour-reminders`,
     `weekly-availability-summary`) and nothing else;
   - accounts made or changed in that time: `select id, email, created_at, updated_at from
     auth.users where updated_at > '<time of the leak>' order by updated_at;`
   - rows: tables with a `created_at` or `updated_at` column show what was written since the
     leak (`select id, updated_at from public.tours where updated_at > '<time of the leak>';`); a
     deletion leaves no trace. Tell the affected users what you cannot rule out.

   The password also read the Vault and every session: rotate the **Notify secret**
   ([Credentials](#worker-secrets)) and end all sessions (case B, step 6).
6. **Notify**: [Who to tell](#who-to-tell). A leaked credential with no sign of use is still a
   breach of confidentiality if it could read personal data. What each one opens, so that you
   need not guess; the names are those of [Credentials](#credentials):

   | Leaked | Personal data it opens | Notification |
   | --- | --- | --- |
   | **Supabase server key**, **production database password** | Everything in the database: every account's email, phone number, contacts, tours, password hash and the secret calendar addresses users connected | Assess for the FDPIC and the users, used or not. The notice asks users to change their password and to renew the calendar address in their calendar service, and you end every session (case B, step 6) |
   | **Twilio Auth Token**, **Twilio API key** | Twilio's message log: the phone numbers that were sent a code and the texts, as far back as the log goes (Monitor → Logs → Messaging, its date filter). It also sends SMS at your cost | Phone numbers are personal data: assess for the FDPIC and the people in the log, used or not. Their notice says the number may be known and to expect SMS that pretend to be TourenBuddy |
   | **Brevo API key** | Brevo's log of sent mails: the addresses and subjects of the sign-in and notification mails (Transactional → Logs), and any contact list in the account. It also sends mail from the TourenBuddy sender | Email addresses are personal data: assess for the FDPIC and the people in the log, used or not. Their notice warns of mails that pretend to be TourenBuddy |
   | **Cloudflare token** | Nothing by itself. It can replace the website and the Worker: a changed website reads what its visitors see and their sessions, a changed Worker uses every Worker secret | Only if Audit Logs or Deployments show a change you did not make: then as the first row. Without one, none |
   | **Brevo SMTP key**, **hook secrets**, **Notify secret**, **Vault secrets** | Nothing to read back. They make the mail supplier or the Worker send a mail, an SMS or a push | None, unless the logs show sends you cannot explain: then warn those recipients |
   | **Web Push keys**, **Apple push key**, **Firebase service account** | Nothing to read; a push also needs the device's address, which is in the database | None |
   | **UAT database password** | The UAT project's test accounts | None, unless real data was ever loaded there |
   | **Backup key** (the age private key) | Nothing by itself: the backups are in the private bucket. With the bucket's files or the storage keys as well: everything in the database, as the first row | As the first row if the bucket's files could be read too (we have no log of reads there: assume so if the storage keys leaked with it) |
   | **Backup storage keys** (Infomaniak) | Encrypted backups, unreadable without the backup key. They can delete them | None, unless the backup key leaked too |
   | **Health secret** | Nothing: the answer names which of four parts fail | None |
   | **Expo token**, **App Store Connect API key**, signing keys, **Project token**, `GOOGLE_SERVICES_JSON` | No user data | None, unless a build you did not make went out: then treat the app as the changed website above |

   "Assess" is the test in [Who to tell](#who-to-tell): how many people, which data, how likely
   the use. Write the answer and the reason into your note either way.

**Several at once** (a laptop, the whole Worker): in this order, most damaging first:

1. Supabase server key (`SUPABASE_SERVICE_ROLE_KEY`) and database passwords: all user data. The
   backup key with the backup storage keys: the same data, as of each day.
2. GitHub access (your account, `ADD_TO_PROJECT_PAT`) and `CLOUDFLARE_API_TOKEN`: they can change
   what users run.
3. `EXPO_TOKEN` and the store keys: they can ship an app.
4. `TWILIO_AUTH_TOKEN`, the Twilio API key: money.
5. `BREVO_API_KEY`: mail in our name.
6. `NOTIFY_WEBHOOK_SECRET`, the two hook secrets, the push keys (APNs, FCM, VAPID).

**If a step fails:** note it and take the next wider switch in [Switches](#switches) for that
supplier (the Worker off, the Data API off) until the rotation works. A `wrangler` command that
fails on sign-in: `npx wrangler@latest login` first. **If you cannot get into the supplier's
account:** [case D](#d-a-supplier-account-is-taken-over-or-lost).

**If it was a false alarm:** a rotated credential needs no undo: the new one stays. Take back any
switch you flipped, in its "Take it back" column.

## B. A user saw another user's data

A report, a screenshot or your own test shows one account reading or changing what belongs to
another.

1. **Evidence first** (owner, 10 minutes): the report with the reporter's account, the time, what
   they saw and how. Then the API log for the function or table involved and the sessions of the
   accounts named ([Keep the evidence](#keep-the-evidence)). Do not fix, ban or delete before this:
   the log is gone in a day and a fix changes what you can still reproduce.
2. **Reproduce it locally, never on production** (owner): `supabase start`, the two QA accounts
   (`.review-kit/qa-accounts.sh`), the reporter's steps. Write down exactly which call returns
   what it should not. If you cannot reproduce it, keep the evidence and ask the reporter for the
   steps; go on with step 3 if the report is credible.
3. **Contain** (owner) with the narrowest switch that closes it:
   - One account doing it on purpose: Ban one account.
   - One function or table rule is wrong: Close one database function, or a migration that
     tightens the rule. Shows it worked: the call from step 2, repeated locally after
     `supabase db reset` and then against production, returns nothing. On production use two
     accounts of your own with a password, never a user's: make them as the App Review account is
     made (`docs/publishing.md`, "Supabase auth", step 5), and delete them afterwards.
   - A file (attachment, track, picture) is readable by the wrong account: Close the files shared
     with others. Close the database API does not close files. If that account may hold links
     from before (it could read the file once, or the rule was wrong for a while): End every
     download link.
   - You cannot tell where it leaks: Close the database API until you can, and Close the files
     shared with others if files may be part of it.
4. **Whose data was read:** [below](#whose-data-was-read).
5. **Fix** (any contributor): a migration with a pgTAP test that fails without it
   (`supabase/tests/`, as `risk_assessment_hardening.sql` does), through a pull request; then
   `supabase db push --remote` from `main`. A Worker fix: `cd services/email-hook && npx
   wrangler@latest deploy`. An app fix: a release (`docs/publishing.md`, "Release flow"; "The
   release stopped at `candidate`" there also gets one out untested), and the update gate if old
   builds must stop (`public/app-config.json`, `min_supported_ios`, `min_supported_android`).
6. **Recover** (owner): take back the switch from step 3. If sessions may have been stolen (a
   changed website, a script flaw), end them all: SQL Editor, `delete from auth.sessions;`. Every
   user signs in again; access already issued runs out within the hour. If content was changed or
   deleted: [Restore the database](#restore-the-database) gives back the rows of the last daily
   backup, never the files. Tell the affected users what is lost.
7. **Notify**: [Who to tell](#who-to-tell).

### Whose data was read

The database does not record reads. What can be established, in this order:

1. **What the flaw could reach.** From step 2: for which accounts, which data. A flaw that needs
   a relationship (a friend, a shared tour) reaches fewer people than one that takes any id.
2. **Who used it.** The API log shows every call of the function or table, and every request for
   a file, in the last day ([Keep the evidence](#keep-the-evidence), three queries): time, IP
   address, user agent. Match the address to accounts with the sessions query. Calls from the
   reporter are the report itself.
3. **Since when.** The flaw exists since the migration or release that introduced it
   (`git log --follow -- <file>`, and when it reached production: `supabase migration list
   --remote`, the release date).
4. **Count the worst case.** If the log does not cover the whole time, assume everyone the flaw
   could reach was affected. The queries, in the SQL Editor:

```sql
-- Everyone connected with one account (if the flaw needs a connection).
select case when request_user_id = '00000000-0000-0000-0000-000000000000'
            then response_user_id else request_user_id end as friend
from public.friendships
where '00000000-0000-0000-0000-000000000000' in (request_user_id, response_user_id);

-- Everyone (if it took any id): how many, and their addresses for the notice.
select count(*) from auth.users;
select id, email from auth.users where deleted_at is null;
```

Write the result into the note: which data, how many people, since when, how sure you are.

## C. Abuse in progress

- **A burst of SMS (pumping) or a Twilio bill:** Stop SMS ([Switches](#switches)). In Twilio:
  Geo Permissions and SMS Pumping Protection ([security.md](./security.md), "Twilio"), then switch
  SMS back on.
- **A burst of mail:** Brevo → Transactional → Logs shows which template. Notification mail:
  Stop push and notification mail. Sign-in codes: Supabase → Authentication → Rate Limits, lower
  "emails sent"; ban the accounts asking.
- **One account harassing or spamming:** `docs/moderation.md`, "Response".
- **Somebody trying every phone number:** a budget already limits it ([security.md](./security.md),
  D3). The account: `select user_id, day, lookups from public.phone_lookup_usage order by lookups
  desc limit 20;`, then Ban one account.
- **The site or the Worker is flooded:** Cloudflare absorbs most of it. The Worker's free plan
  stops at 100,000 requests a day; the Workers & Pages overview shows the count.

## D. A supplier account is taken over or lost

Somebody else is in the account, or you are locked out.

1. **You can still sign in:** change the password, end the other sessions, turn on two-factor
   sign-in, remove members, tokens and keys you did not create. Then rotate every credential of
   that supplier in [Credentials](#credentials).
2. **You are locked out:** use the supplier's recovery, from a device you trust:

   | Supplier | Recovery |
   | --- | --- |
   | Supabase | `https://supabase.com/support` |
   | Cloudflare | `https://developers.cloudflare.com/fundamentals/user-profiles/2fa/` (recovery codes), then Cloudflare support |
   | Twilio | `https://help.twilio.com` |
   | Brevo | `https://help.brevo.com` |
   | GitHub | `https://docs.github.com/authentication/securing-your-account-with-two-factor-authentication-2fa/recovering-your-account-if-you-lose-your-2fa-credentials` |
   | Expo | `https://expo.dev/contact` |
   | Apple | `https://developer.apple.com/contact/` |
   | Google (Play, Firebase) | `https://support.google.com/accounts/answer/7682439` |
   | Infomaniak | `https://www.infomaniak.com/en/support` |

3. **Meanwhile, cut what that supplier holds from the other side:**
   - Supabase lost: nothing else can close the database. Tell users at once ([Who to
     tell](#who-to-tell)) and take the website down to a notice (Roll the website back does not
     help; deploy a page that says so).
   - Cloudflare lost: the domain's registrar can point `tourenbuddy.ch` elsewhere
     ([Accounts](#accounts), "The domain's registrar"). Mail to `feedback@tourenbuddy.ch` stops
     arriving too: watch the GitHub Security tab for reports meanwhile. In Supabase, turn both Auth hooks off so the Worker gets
     nothing, and rotate the server key so the Worker's copy is dead.
   - Twilio lost: Stop SMS in Supabase. Brevo lost: the Send Email hook off.
   - GitHub lost: rotate every repository secret at its supplier
     ([Credentials](#credentials), "GitHub Actions secrets"): the copies in GitHub are then dead.
     The production database password is not among them.
   - Infomaniak lost: what is stored there is unreadable without the backup key. New storage keys
     if you get back in; otherwise a new account, project and bucket (`docs/publishing.md`,
     "Database backup", steps 3 to 5), and a backup at once.
4. Treat everything the account could read as read: case A, step 6.

## E. The health check failed

GitHub mailed that a run of "Health check" failed (`.github/workflows/health.yml`, every 15
minutes; [security.md](./security.md), "Backups and alerts"). An outage is not yet an incident:
find the part first. Open the run from the mail. Each of its four steps is one part, and one that
gets no answer tries three times before it fails.

| Failed step | It means | Look at | Do |
| --- | --- | --- | --- |
| **Website** | `https://tourenbuddy.ch/` did not load | `https://www.cloudflarestatus.com`; Cloudflare dashboard → Workers & Pages → `tourenbuddy-native` → Deployments | After a release: Roll the website back ([Switches](#switches)). Cloudflare is down: wait. The installed iOS and Android apps do not need the website |
| **Database API** | Supabase did not answer: no app can sign in, load or save | `https://status.supabase.com`; the dashboard: is the project paused, or over a limit of the Free plan? | Paused: Resume project. Otherwise wait, and tell users if it lasts ([Who to tell](#who-to-tell) only if data was affected) |
| **Sign-in settings** | A sign-in setting in the dashboard is not what the apps rely on: an address or a number gets a session unconfirmed, or anybody gets one without either. Or no answer came (then "Database API" failed too) | Supabase dashboard → Authentication → Sign In / Providers | Set it back (`docs/publishing.md`, "Supabase auth", step 2). Nobody of us changed it: somebody else is in the Supabase account, [case A](#a-a-credential-leaked). Accounts made meanwhile: the sessions query ([Keep the evidence](#keep-the-evidence)) |
| **Worker, and what it sends with** | The Worker did not answer `200` with every part `ok`. The step's log prints its answer | The answer, below | Below |

The Worker's answer, as the log prints it:

- `"database":"failed"`: the Worker's server key is refused, or the database is down (then the step
  "Database API" failed too). Push, notification mail, calendar sync and account deletion stop.
  [Credentials](#credentials), "Supabase server key".
- `"mail":"failed"`: Brevo refuses the Worker's key, Brevo is down (`https://status.brevo.com`),
  or the account has no sends left (the Worker's log then says "no send credits left"; Brevo →
  the plan's page shows the count, and on the Free plan it fills again the next day). No sign-in
  codes by mail, so nobody new can sign in on the web. "Brevo API key".
- `"sms":"failed"`: Twilio refuses the request (`https://status.twilio.com`): the API key was
  deleted or the Auth Token changed, the messaging service is gone, or the account is suspended
  (an unpaid balance). No phone codes. Twilio console → the account's banner and Monitor → Logs →
  Errors; "Twilio API key" and "Twilio Auth Token".
- `"backup"`: not judged by this check. It is what "Backup check" reads once a day
  ([Restore the database](#restore-the-database), "Backup check failed").
- `"off"`: a setting of that part is missing in the Worker, and what the part does fails:
  `"mail"` its key, the Send Email hook secret or a sign-in template id (no codes by mail);
  `"sms"` a Twilio value or the Send SMS hook secret (no phone codes); `"database"` its address
  or server key; `"notifications"` the notify secret, a Web Push key or a notification template
  id (no push or notification mail). The Worker's log names it (Cloudflare dashboard → Workers &
  Pages → `tourenbuddy-email-hook` → Logs: `[health] <part>: not set: <NAME>`). In
  `services/email-hook`: `npx wrangler@latest secret list` shows which name is gone. Set it
  again with `npx wrangler@latest secret put <NAME>`, then `npx wrangler@latest deploy`. Then run
  the check by hand (`gh workflow run health.yml`) and have a real code sent to you. Where each
  value comes from (the guides are in `services/email-hook`):
  - A key a supplier issues (`BREVO_API_KEY`, the Twilio values, `SUPABASE_SERVICE_ROLE_KEY`)
    cannot be read back: make a new one as its row in [Credentials](#credentials) says ("Brevo
    API key", "Twilio API key", "Twilio Auth Token", "Supabase server key").
  - `"mail"`: `README.md`, "Secrets", has the names. The two sign-in template ids
    `BREVO_TEMPLATE_EN` and `BREVO_TEMPLATE_DE` are the numbers of the templates `otp_en` and
    `otp_de` in Brevo → Transactional → Templates.
  - `"sms"`: `SETUP-SMS.md` (the account and messaging service ids: Twilio console).
  - `"database"` (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`): `SETUP-NOTIFICATIONS.md`,
    "3. Set Worker secrets"; the address is Supabase dashboard → Project Settings → API.
  - `"notifications"`, the notify secret `NOTIFY_WEBHOOK_SECRET`: the database holds the same
    value. Read it in the Supabase SQL Editor (`select decrypted_secret from
    vault.decrypted_secrets where name = 'notify_webhook_secret';`) and put it into the Worker.
    To make a new one in both places instead: the **Notify secret** row in
    [Credentials](#credentials).
  - `"notifications"`, a Web Push key: `VAPID_SUBJECT` is `mailto:no-reply@tourenbuddy.ch`.
    `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` cannot be read back anywhere (the Worker and
    GitHub only take values): put in your own copy, or make a new pair by the **Web Push keys**
    row in [Credentials](#credentials). A new public key also goes to GitHub, the web app is
    released again, and every browser subscribes again.
  - `"notifications"`, a notification template id (`BREVO_TEMPLATE_FRIEND_…`, `…_TOUR_…`): the
    table in `SETUP-NOTIFICATIONS.md`, step 2, names each template; its number is in Brevo →
    Transactional → Templates.
  - A hook secret (`SEND_EMAIL_HOOK_SECRET`, `SEND_SMS_HOOK_SECRET`): Supabase holds the other
    copy; its row in [Credentials](#credentials) makes a new one on both sides.
- `HTTP 401`: the secret `HEALTH_SECRET` differs between GitHub and the Worker: set both again
  ("Health secret"). "Not set up": it is missing in GitHub.
- `HTTP 000`, `404`, `405` or `5xx`: the Worker does not run, or an older version is deployed.
  Cloudflare dashboard → Workers & Pages → `tourenbuddy-email-hook` → Deployments and Logs; deploy
  again: `cd services/email-hook && npx wrangler@latest deploy`.

A key that is refused though you did not change it is a sign of case
[A](#a-a-credential-leaked) or [D](#d-a-supplier-account-is-taken-over-or-lost): somebody else may
have rotated it.

The next run passes without your doing: a short outage of at least a minute. Nothing to do; note
it if it repeats. No mail for weeks proves nothing by itself: GitHub pauses the schedules of a
repository without activity for 60 days (Actions → Health check shows the last run; "Enable
workflow" there). To stop the mails while you work on a known outage:
`gh variable set HEALTH_CHECK --body false`, and `true` again afterwards.

## Restore the database

One file a day in the private bucket at Infomaniak (`scripts/db-backup/backup.sh`, run on your
Mac at 12:30 or at the next wake after it): `tourenbuddy-<date>T<time>Z.sql.gz.age`, encrypted
for the backup key. It holds every row, the accounts and their password hashes included. Not in
it: the schema (the migrations have it), the files in Storage (attachments, tracks, pictures),
the Vault secrets, and whatever was written after the dump. Kept for 30 days.

A decrypted dump is every user's data in clear: work in a new folder outside the repository and
outside any synced folder, and delete it when you are done.

**"Backup check" failed** (a mail from GitHub, once a day), or the Mac showed "TourenBuddy backup
failed". The newest backup is older than three days, or its record could not be read; the run's
log says which. On the Mac: `tail -n 30 ~/.tourenbuddy-backup/backup.log`.

| The log says | It means | Do |
| --- | --- | --- |
| Nothing new for days | The Mac was off, or the daily run is not installed (`launchctl print gui/$(id -u)/ch.tourenbuddy.db-backup` answers "Could not find service") | `~/.tourenbuddy-backup/backup.sh` makes one now; `backup.sh install` from the repository's `scripts/db-backup/` installs the run again |
| `security: … could not be found in the keychain` | A Keychain item is missing or the Keychain is locked | `docs/publishing.md`, "Database backup", steps 4 and 5 |
| `pg_dump: error: … password authentication failed` | The database password changed | The Keychain item `tourenbuddy-backup-db-password` ([Credentials](#credentials), "Production database password") |
| `pg_dump: error: … server version mismatch` | Supabase runs a newer Postgres than the Mac's `pg_dump` | `brew install postgresql@<that version>`, and the version in the script's `PATH` line |
| `The dump is incomplete` | The dump ended early or lacks the accounts or the tours | Run it again; if it repeats, look at Supabase (`https://status.supabase.com`) before trusting any older backup less |
| `upload failed`, `AccessDenied`, `NoSuchBucket` | The storage keys or the bucket | "Backup storage keys" in [Credentials](#credentials); the bucket's name in `~/.tourenbuddy-backup/config` |
| `relation "public.backup_log" does not exist` | The migration is not in production | `supabase db push --remote`, from `main` |
| `… is stored, but could not be recorded` | The encrypted file is in the bucket; only the row that "Backup check" reads is missing | The line above it says why (most often the next row here). Run it again once that is fixed: the next run records its own file |
| `… is stored and recorded, but the files older than 30 days could not be deleted` | The backup is fine; old files stay | The bucket's lifecycle rule deletes them too: read it back (`docs/publishing.md`, "Database backup", step 4) |

The mail though the Mac's log ends with `Done`: the Worker cannot read the record ("could not be
read" in the run's log): deploy the Worker, and see "The health check failed" for its database
key. One missed day is one day more that a restore would lose. To stop the mails while the Mac is
away on purpose: `gh variable set DB_BACKUP --body false`, and `true` again afterwards.

### Into the local stack

The drill (do it once after the setup, and after every change to the backup), and the first step
of every restore. Tried on 2026-12-28 with a backup of the local stack that the script made and
stored, and on 2026-12-31 with a production backup from Infomaniak.

1. Fetch the file of the day you want, in that folder. On the Mac that makes the backups:

   ```bash
   . ~/.tourenbuddy-backup/config
   export AWS_ACCESS_KEY_ID=$(security find-generic-password -a "$USER" -s tourenbuddy-backup-s3-access-key -w)
   export AWS_SECRET_ACCESS_KEY=$(security find-generic-password -a "$USER" -s tourenbuddy-backup-s3-secret-key -w)
   export AWS_DEFAULT_REGION=$BACKUP_S3_REGION AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
   aws --endpoint-url "$BACKUP_S3_ENDPOINT" s3 ls "s3://$BACKUP_S3_BUCKET/"
   aws --endpoint-url "$BACKUP_S3_ENDPOINT" s3 cp "s3://$BACKUP_S3_BUCKET/<file>" .
   ```

   On another computer (the Mac is gone): `brew install awscli age`, the endpoint
   `https://s3.gva2.infomaniak.cloud`, the region `gva2`, the bucket's name and the two storage
   keys from your password manager.

2. Decrypt it, with the backup key from your password manager in a file for as long as this takes
   (`brew install age`):

   ```bash
   age -d -i <the backup key file> <file> | gunzip > data.sql
   ```

3. The local stack with the schema and no rows. In the repository, on the commit production runs
   (`main` after the last `supabase db push --remote`): `supabase db reset --no-seed`. The schema
   comes from the migrations: the backup holds rows only.
4. Empty the tables the migrations filled and load the data, all or nothing. The `awk` part
   leaves out the `COPY` of every table without rows: it holds no data, but still fails when
   production's Supabase is newer and its table has a column the target lacks.

   ```bash
   LC_ALL=C awk '
     !c && /^COPY .* FROM stdin;$/ { h = $0; c = 1; next }
     c == 1 && /^\\\.$/ { c = 0; next }
     c == 1 { print h; c = 2 }
     { print }
     c == 2 && /^\\\.$/ { c = 0 }
   ' data.sql > load.sql
   { echo 'set session_replication_role = replica;'
     grep -oE '^COPY "[^"]+"\."[^"]+"' data.sql | sed -E 's/^COPY (.*)$/delete from \1;/'
   } > empty.sql
   cat empty.sql load.sql | docker exec -i supabase_db_tourenbuddy_frontend_vue \
     psql -U postgres -v ON_ERROR_STOP=1 --single-transaction -f -
   ```

   It ends with `COMMIT`. An `ERROR` names the table, and nothing was loaded.

   `column "…" of relation "…" does not exist`, for a table of Supabase's own (`auth`, `storage`):
   it has rows, and the local stack runs an older Supabase than production (first seen on
   2026-12-31 with `auth.custom_oauth_providers`, then without rows). Take over production's
   versions in the main checkout: `supabase link --project-ref <production ref>`, then
   `supabase stop && supabase start`, and go on from step 3. If it stays, update the Supabase CLI
   and repeat. For a table in `public`, the local schema is not production's: step 3 again, on the
   right commit.

5. Look: `npm run web` against the local stack (README, "Backend"), sign in with your own address
   and password. Your tours, contacts and friends are there; attachments and pictures do not load
   (the files are not in the backup). Or count: Studio (`http://127.0.0.1:54323`) → `auth.users`,
   `tours`.
6. Afterwards: `supabase db reset` (the seed is back; `.review-kit/qa-accounts.sh` for the review
   accounts), and delete the folder, the backup key's file in it included.

### Rows were lost or changed in production

A bad migration, a deletion, an intruder. Never load the whole dump over production: it would
throw away everything written since that backup.

1. [Keep the evidence](#keep-the-evidence), and stop what is still changing rows
   ([Switches](#switches)).
2. Restore into the local stack (above).
3. Print the rows of a table as `insert` statements, and keep the lines of the lost rows:

   ```bash
   docker exec supabase_db_tourenbuddy_frontend_vue \
     pg_dump -U postgres --data-only --column-inserts --table public.tours postgres
   ```

4. Run those lines in production: Supabase dashboard → SQL Editor, inside `begin;` … `commit;`,
   parents before children (a tour before its partners and attachments). Data only: a schema
   change still goes through a migration.

### The whole database is gone

The project was deleted, or cannot be trusted any more. Not tried.

1. A new Supabase project in the same region, and its one-time setup again: `docs/publishing.md`
   (auth settings, hooks) and `services/email-hook/SETUP-NOTIFICATIONS.md` (Vault secrets).
2. The schema: `supabase db push --remote=<its Session pooler connection string>`.
3. The data: step 4 above, with `psql "<that connection string>"` in place of `psql -U postgres`.
4. The new URL and keys: the Worker's secrets, the repository secrets, then a web release and new
   store builds. Installed apps cannot connect until they update. The files are gone: rows that
   point to one (attachments, tracks, pictures) show nothing.

## Credentials

Every credential the project's documents name: **24 credentials** (11 in the Worker, 3 for the
databases and the UAT project, 3 in GitHub Actions, 2 for the backup, 4 for the stores,
1 local) and the
**11 accounts** (Supabase, Cloudflare, Twilio, Brevo, GitHub, Expo, Apple, Google, Infomaniak, the
domain's registrar, the mailbox that receives `feedback@tourenbuddy.ch`). Values
that look like secrets but are public are listed under each table. "Put it" commands run in `services/email-hook` for
Worker secrets (`npx wrangler@latest secret put <NAME>` takes effect at once, no deploy) and
anywhere in the repository for GitHub secrets (`gh secret set <NAME>`). New before old wherever
the supplier allows two at a time: then nothing stops.

### Worker secrets

| Credential | New one from | Put it | Stops meanwhile | Also update | Shows it worked |
| --- | --- | --- | --- | --- | --- |
| **Supabase server key** `SUPABASE_SERVICE_ROLE_KEY` | Supabase dashboard → Settings → API Keys → create a secret key (`sb_secret_…`). See the note below if the old one is the legacy key | `npx wrangler@latest secret put SUPABASE_SERVICE_ROLE_KEY`, then delete the old secret key in the dashboard | Nothing, if the new key is in before the old is deleted. With a wrong key: push and notification mail, calendar sync, account deletion, moderation mail. Sign-in codes are not affected | The local `.review-kit` uses its own local key: nothing | In the app, with a calendar connected: Calendar sync → Sync now ends with "Synced"; `npx wrangler@latest tail` shows no `[verifySupabaseJwt] 401` |
| **Brevo API key** `BREVO_API_KEY` | Brevo → the account menu → SMTP & API → API Keys → Generate a new API key | `npx wrangler@latest secret put BREVO_API_KEY`, then delete the old key in Brevo | Nothing, in that order. With a wrong key: no sign-in codes by mail, no notification or moderation mail | The UAT Supabase project's SMTP settings, if they use the same Brevo account (`docs/publishing.md`, "UAT backend") | Ask for a sign-in code for your own account: it arrives |
| **Send Email hook secret** `SEND_EMAIL_HOOK_SECRET` | Supabase dashboard → Authentication → Hooks → Send Email hook → generate a new secret | Right away: `npx wrangler@latest secret put SEND_EMAIL_HOOK_SECRET`, pasted as shown (`v1,whsec_…`) | Sign-in codes by mail, for the minute between the two steps. Do it at a quiet time unless it leaked | | A sign-in code arrives |
| **Send SMS hook secret** `SEND_SMS_HOOK_SECRET` | Same page, Send SMS hook (`services/email-hook/SETUP-SMS.md`, step 3) | `npx wrangler@latest secret put SEND_SMS_HOOK_SECRET` | Phone codes, for that minute | | A phone code arrives on a test account |
| **Notify secret** `NOTIFY_WEBHOOK_SECRET` | `openssl rand -base64 32` | `npx wrangler@latest secret put NOTIFY_WEBHOOK_SECRET`, then at once in the SQL Editor: `select vault.update_secret(id, '<the value>') from vault.secrets where name = 'notify_webhook_secret';` | Push and notification mail for events between the two steps (the inbox still shows them) | | A friend request between two test accounts sends a push; `select status_code, created from net._http_response order by created desc limit 5;` shows 200 |
| **Twilio API key** `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` (what the Worker sends with once both are set: `services/email-hook/SETUP-SMS.md`, "An API key in place of the Auth Token") | Twilio console → Account → API keys & tokens → Create API key, type Standard | `npx wrangler@latest secret put TWILIO_API_KEY_SID` and `TWILIO_API_KEY_SECRET`, then delete the old key in Twilio | Phone codes, for the seconds between the two commands (the Worker then holds the new SID with the old secret): have both values ready and run one right after the other, at a quiet time. Only the first switch from the Auth Token breaks nothing: the Worker sends with the token until both parts are set. If it leaked, delete the old key first and accept that phone codes fail until the new one is in | | `gh workflow run health.yml` passes, and a phone code arrives on a test account |
| **Twilio Auth Token** `TWILIO_AUTH_TOKEN` (in the Worker only until the API key is set; always in Supabase's phone settings) | Twilio console → Account Info → Go to account settings → Keys & Credentials → API keys & tokens → Auth Tokens → Request a secondary token | The secondary into Supabase dashboard → Authentication → Sign In / Providers → Phone. Into the Worker only while it still sends with the token: `npx wrangler@latest secret list` shows `TWILIO_AUTH_TOKEN` and no `TWILIO_API_KEY_SID`; then `npx wrangler@latest secret put TWILIO_AUTH_TOKEN`. Once the Worker sends with the API key, never put the token back into it: that would return the account's master credential to the Worker. Then Promote to primary in Twilio (the old primary is deleted, and calls using it fail) | Nothing, in that order. If it leaked, promote first and accept that phone codes fail until both places have it | `TWILIO_ACCOUNT_SID` and `TWILIO_MESSAGING_SERVICE_SID` are not secret and stay | A phone code arrives |
| **Web Push keys** `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY` | `npx web-push generate-vapid-keys` | Both as Worker secrets; the public one also as the repository secret `VAPID_PUBLIC_KEY` (`gh secret set VAPID_PUBLIC_KEY`), then release the web app | Web push for every browser until it subscribes again with the new key (Profile → Notifications off and on). iOS and Android push are not affected | `docs/publishing.md`, GitHub secrets | A web push arrives after subscribing again |
| **Apple push key** `APNS_PRIVATE_KEY`, `APNS_KEY_ID` | developer.apple.com → Certificates, Identifiers & Profiles → Keys → new key with Apple Push Notifications service | `npx wrangler@latest secret put APNS_KEY_ID` and `APNS_PRIVATE_KEY` (the whole `.p8`), then revoke the old key: Keys → the key → Revoke | Nothing, in that order. With a wrong key: no iOS push | | A push arrives on an iPhone |
| **Firebase service account** `FCM_SERVICE_ACCOUNT` | Firebase console → Project settings → Service accounts → Generate new private key | `npx wrangler@latest secret put FCM_SERVICE_ACCOUNT` (the whole JSON), then delete the old key in Google Cloud console → IAM & Admin → Service Accounts → the account → Keys | Nothing, in that order. With a wrong key: no Android push | The Mac's `.review-kit/fcm-service-account.json` | A push arrives on an Android phone |
| **Health secret** `HEALTH_SECRET` | `openssl rand -base64 32` | `npx wrangler@latest secret put HEALTH_SECRET`, then `gh secret set HEALTH_SECRET` with the same value | The health check fails until both have it: one alert mail at most | | `gh workflow run health.yml`, and the run passes |

Not secret, though stored as Worker secrets (nothing to rotate): `SUPABASE_URL`, the
`BREVO_TEMPLATE_…` ids, `VAPID_SUBJECT`, `APNS_TEAM_ID`, `TWILIO_ACCOUNT_SID`,
`TWILIO_MESSAGING_SERVICE_SID`, `MODERATION_EMAIL`, `APP_URL`.

**The legacy Supabase keys.** If the Worker still holds the legacy `service_role` key (a long
`eyJ…` value), it cannot be revoked alone: disabling the legacy keys (Settings → API Keys) also
disables the legacy `anon` key that every installed app carries, and the apps stop until they are
rebuilt with a new key. Rotating the JWT secret (Project Settings → JWT Keys) does the same and
signs every user out. So, in that case: create an `sb_secret_…` key and put it in the Worker
first (above), then close the door the leaked key opens with Close the database API only if the
log shows it being used, and plan the move of the apps to a publishable key as a release.
[security.md](./security.md), O3, asks to make that move before it is needed.

### Database

| Credential | New one from | Put it | Stops meanwhile | Also update | Shows it worked |
| --- | --- | --- | --- | --- | --- |
| **Production database password** | Supabase dashboard → Database → Settings → Reset database password | Your password manager; the CLI asks for it at the next `supabase db push --remote` | Nothing for users: only your CLI and the daily backup connect with it. The backup fails until the Keychain has the new one | The Mac's Keychain: `security add-generic-password -U -a "$USER" -s tourenbuddy-backup-db-password -w` (it asks for the value) | `supabase migration list --remote` connects; `~/.tourenbuddy-backup/backup.sh` ends with `Done` |
| **UAT database password** (in `PREVIEW_SUPABASE_DB_URL`) | The UAT project, same page | `gh secret set PREVIEW_SUPABASE_DB_URL` with the new connection string (`docs/publishing.md`, "UAT backend", step 2) | Migrations to the UAT project after a merge | | `gh workflow run uat.yml`: its `migrate` job passes |
| **Brevo SMTP key** (`BREVO_SMTP_API_KEY` in the local `supabase/.env`; the UAT project's SMTP settings) | Brevo → the account menu → SMTP & API → SMTP → generate a new SMTP key, then delete the old one | UAT project → Authentication → Emails → SMTP Settings (`docs/publishing.md`, "UAT backend", step 3) | Sign-in codes by mail on UAT, only while its Send Email hook is off | The local `supabase/.env`, then `supabase stop && supabase start` | A sign-in code arrives on UAT with the hook off |
| **Vault secrets** `notify_webhook_secret`, `notify_hook_url` | See "Notify secret" above; the URL is not secret | | | | |

The UAT Worker (`tourenbuddy-email-hook-uat`) holds its own set of the Worker secrets, with the UAT
project's server key: rotate each as in the first table, adding `--env uat` to the command. Its
Brevo and Twilio keys are its own but belong to the same accounts: a leaked one can send mail and SMS
in our name, so treat it like production's. Its push keys reach production's apps too: the Apple key
is the same one (put a new one into both Workers before revoking the old), the Firebase key is its
own, of the same Firebase project.

The apps' key (`EXPO_PUBLIC_SUPABASE_ANON_KEY`, repository secrets `SUPABASE_ANON_KEY`,
`PREVIEW_SUPABASE_ANON_KEY`) is public by design: it ships in every app and gives only what a
signed-out visitor gets. It is not rotated in an incident.

The key that signs download links (Supabase dashboard → Storage → URL signing keys) is Supabase's
own and never leaves it: there is nothing to replace after a leak elsewhere. Rotating and revoking
it is a switch: "End every download link".

### GitHub Actions secrets

| Credential | New one from | Put it | Stops meanwhile | Also update | Shows it worked |
| --- | --- | --- | --- | --- | --- |
| **Cloudflare token** `CLOUDFLARE_API_TOKEN` | Cloudflare dashboard → profile icon → Profile → API Tokens → the token's menu → Roll (the old value dies at once) | `gh secret set CLOUDFLARE_API_TOKEN` | The web deploy to UAT, the website deploy of a release, the weekly ski-route data. The live sites stay up | | `gh workflow run uat.yml`: its `web` job passes |
| **Expo token** `EXPO_TOKEN` | `https://expo.dev/settings/access-tokens`: delete the old one, create a new one | `gh secret set EXPO_TOKEN` | Store builds and submissions of a candidate and a release | | The next candidate builds, or `EXPO_TOKEN=<the value> npx eas-cli@latest whoami` |
| **Project token** `ADD_TO_PROJECT_PAT` | `https://github.com/settings/tokens`: regenerate | `gh secret set ADD_TO_PROJECT_PAT` | New `bug` and `user-feedback` issues are not put on the backlog project | | A new labeled issue appears on the project |
| `GOOGLE_SERVICES_JSON` | Not a credential: Firebase's app configuration, restricted to the app. Replaced only when the Firebase project changes (`docs/publishing.md`, "Android") | | | | |

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `NOTIFY_HOOK_URL`, `VAPID_PUBLIC_KEY`, `CLOUDFLARE_ACCOUNT_ID`,
and the `PREVIEW_…` URL and keys are stored as secrets but are not secret.

### Backup

| Credential | New one from | Put it | Stops meanwhile | Also update | Shows it worked |
| --- | --- | --- | --- | --- | --- |
| **Backup key** (the age private key; only its public half is on the Mac, in `~/.tourenbuddy-backup/config`) | `age-keygen -o backup-key.txt` | The file: your password manager and one copy offline, nowhere else. The public key it prints: `BACKUP_AGE_RECIPIENT` in `~/.tourenbuddy-backup/config` | Nothing | Keep the old key until the backups made with it are gone (30 days): only it opens them. If it leaked, rotate the storage keys too, and delete the old files in the bucket if they could have been read | `~/.tourenbuddy-backup/backup.sh`, then the drill ([Restore the database](#restore-the-database)) with the new file and key |
| **Backup storage keys** (Infomaniak's S3 access key and secret key; they reach everything in that Infomaniak project, which holds the backup bucket only) | `openstack ec2 credentials create`, then `openstack ec2 credentials delete <the old access key>` (`docs/publishing.md`, "Database backup", step 4: download `clouds.yaml` again first, and delete it afterwards) | The Mac's Keychain: `security add-generic-password -U -a "$USER" -s tourenbuddy-backup-s3-access-key -w` and the same for `tourenbuddy-backup-s3-secret-key`; your password manager | The daily backup, until both are in | | `~/.tourenbuddy-backup/backup.sh` ends with `Done`: a new file in the bucket |

The production database password is in the same Keychain (`tourenbuddy-backup-db-password`): its
row is under "Database". The config file's values (the database's host and user, the public key,
the endpoint and the bucket's name) are not secret. Lost the backup key and no copy left: every
stored backup is unreadable. Make a new key at once, run the backup, do the drill.

### Stores and signing

| Credential | New one from | Put it | Stops meanwhile | Shows it worked |
| --- | --- | --- | --- | --- |
| **App Store Connect API key** | App Store Connect → Users and Access → Integrations → revoke the key, create a new one (App Manager) | `npx eas-cli@latest credentials --platform ios`, profile `production` | iOS submissions | The next release submits |
| **iOS distribution certificate** | The same command: let EAS create a new one; revoke the old at developer.apple.com → Certificates | Held by EAS | iOS builds until it is replaced. Installed apps keep working | The next build is signed |
| **Android upload key** | Play Console → the app → Test and release → App integrity → Play app signing → Request upload key reset; `npx eas-cli@latest credentials --platform android` for the new keystore | Held by EAS; its SHA-256 into `public/.well-known/assetlinks.json` (`docs/publishing.md`, "Android", App Links) | Android uploads until Google has registered the new key. Installed apps keep working: Google holds the app signing key | An upload is accepted |
| **Play service account key** | Google Cloud console → IAM & Admin → Service Accounts → the account → Keys → add a JSON key, delete the old | `npx eas-cli@latest credentials --platform android` | Android submissions | The next release submits |

### Accounts

Your sign-in at Supabase, Cloudflare, Twilio, Brevo, GitHub, Expo, Apple, Google and Infomaniak
(the Manager, and the Public Cloud project's OpenStack user with its own password): password and
two-factor sign-in. Compromised or lost: [case D](#d-a-supplier-account-is-taken-over-or-lost).

Two more that no credential table names, because nothing in the repository holds them:

- **The domain's registrar.** Where `tourenbuddy.ch` is registered and where its name servers are
  set to Cloudflare's. Whoever holds this account can move the website and the mail elsewhere.
  It is Hostinger (owner, 2026-12-23): hPanel → Domains → `tourenbuddy.ch`. Keep its password and
  two-factor sign-in like a supplier's. Lost: Hostinger's account recovery (sign-in page →
  "Forgot password"; without access to the account's mail address, their support with proof of
  identity); until it is back, nothing changes for users as long as the name servers stay.
- **The mailbox that receives `feedback@tourenbuddy.ch`.** The address has no mailbox of its own
  (`docs/feedback-email.md`): Cloudflare Email Routing forwards it to your mailbox at Hostinger
  (hPanel → Emails; owner, 2026-12-23), and you answer as `feedback@` through Brevo's SMTP relay
  ("Send mail as"). Vulnerability reports, users' questions and the moderation alerts arrive
  there. It hangs on three sign-ins: Cloudflare (the forwarding rule), Hostinger (the mailbox; the
  same account as the registrar above, so that one sign-in guards both), Brevo (the SMTP key the
  mailbox sends with: the row "Brevo SMTP key" above, then enter the new key in the mailbox's
  "Send mail as" settings). Mailbox lost or taken over: Cloudflare dashboard → `tourenbuddy.ch` →
  Email → Email Routing → Routing rules: point `feedback` at another mailbox you hold (Cloudflare
  mails that address a confirmation first), then recover the old one in Hostinger (hPanel → Emails
  → the mailbox → change password; with the Hostinger account itself lost, its account recovery
  as for the registrar).
  **Mailing many users at once** (the notice below): not from this mailbox. Export the addresses
  in the SQL Editor (`select u.email, p.locale from auth.users u join public.user_profile p on
  p.id = u.id where u.id in (…);`) and send through Brevo, one mail per recipient, never one mail
  with every address in To or Cc. Brevo's free plan sends 300 mails a day
  (`docs/feedback-email.md`): for more, upgrade the plan for that month, or send over several days,
  the most affected first.

**Command-line sign-ins on a lost laptop.** Each tool keeps its own sign-in, separate from the
credentials above. From another device:

| Tool | End its sign-in |
| --- | --- |
| Supabase CLI (`supabase login`) | `https://supabase.com/dashboard/account/tokens`: delete the token |
| GitHub CLI (`gh auth login`) and git over SSH | github.com → Settings → Applications → Authorized OAuth Apps → GitHub CLI → Revoke. Settings → SSH and GPG keys: delete the laptop's key. Settings → Sessions: revoke the laptop's web sessions |
| Wrangler (`wrangler login`) | Cloudflare documents no switch for it from another device (`wrangler logout` runs on the laptop itself). Dashboard → My Profile → Sessions → Revoke ends the dashboard sign-ins; change the password, and ask Cloudflare support to revoke Wrangler's access. Until they confirm, treat the laptop as able to deploy: watch Audit Logs and the Deployments of the Worker and the two Pages projects (case A, step 4) |
| OpenStack CLI (`~/.config/openstack/clouds.yaml`, Infomaniak: only if the file was kept after the backup's setup) | The file is the sign-in to the project that holds the backups: its user, and the password if the file holds one. Infomaniak Manager → Public Cloud → the project → its users: change that user's password, or delete the user and make a new one. Storage keys made earlier stay valid whatever the password: replace them too ("Backup storage keys" in [Credentials](#credentials)), and look into the bucket: 30 files, the newest from today or yesterday |
| EAS CLI (`eas login`) | `https://expo.dev/settings/access-tokens`: delete every token. Change the account password: Expo's documentation implies that this signs out every session, but does not say so outright, so check Builds and Submissions afterwards (case A, step 4) |

### Local copies

- After any rotation, update the copies on the Mac that hold the old value:
  `services/email-hook/.dev.vars`, `supabase/.env`, `.env.local`,
  `.review-kit/fcm-service-account.json`. All are git-ignored. A lost or stolen laptop means every
  value in them leaked: [case A](#a-a-credential-leaked), "Several at once".
- **The Mac's Keychain** holds what the daily backup needs: the production database password
  and the backup storage keys (`tourenbuddy-backup-…`). FileVault and the login password guard
  them; a lost Mac that was unlocked, or whose password is known, leaks all three: rotate them
  ("Database", "Backup").
- **OpenStack sign-in file** (`~/.config/openstack/clouds.yaml`): needed only to make or replace
  the backup storage keys, so the setup deletes it afterwards (`docs/publishing.md`, "Database
  backup", step 4). If a copy is on the Mac, a lost laptop leaks the sign-in to the backup's
  project: "Command-line sign-ins on a lost laptop", above.
- **Backup key file**: it belongs in the password manager, not on the Mac. If a copy is on the
  Mac, a lost laptop leaks it: rotate it and the storage keys ("Backup").
- **Review bridge token** (`.review-kit/token`): lets whoever holds it drive the Simulator and the
  emulator on this Mac while `review-up.sh` runs. New one: stop `review-up.sh`, delete
  `.review-kit/token`, run `.review-kit/setup-mac.sh` again (`.review-kit/README.md`, "One-time
  setup: iOS (Mac)"),
  start `review-up.sh`. Nothing else uses it.

Named in `supabase/config.toml` but not in use, so nothing to rotate: `OPENAI_API_KEY`, the S3 keys,
`SUPABASE_AUTH_EXTERNAL_APPLE_SECRET` (the provider is off), `TWILIO_VERIFY_SERVICE_SID`.
`SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN` is a placeholder for the local stack.

## Who to tell

Not legal advice: read the article named before you send. The Swiss texts:
Data Protection Act (FADP), `https://www.fedlex.admin.ch/eli/cc/2022/491/en#art_24`; Data Protection
Ordinance, `https://www.fedlex.admin.ch/eli/cc/2022/568/en#art_15`.

| Whom | When it is required | By when | How |
| --- | --- | --- | --- |
| **FDPIC** (Swiss data protection authority) | A breach of data security that is likely to lead to a **high risk** for the people affected (Art. 24 FADP). High risk is likely when contacts, phone numbers, locations of planned tours or account access of many people reached somebody they should not have | **As soon as possible** after you know | The online form `https://databreach.edoeb.admin.ch/report`. Guidance: `https://www.edoeb.admin.ch/en/guidelines-data-breach` |
| **The people affected** | When it is needed to protect them (they must change a password, watch for phishing, know their number is out), or the FDPIC asks (Art. 24 para. 4 FADP) | With the FDPIC notice, sooner if they can act | Mail from `feedback@tourenbuddy.ch` to the account addresses; the text below |
| **An EU data protection authority** | Only if the GDPR applies. The apps are offered in Switzerland only (`docs/publishing.md`, "App Store Connect"), and the legal pages follow the FADP alone. If people in the EU or EEA were affected and the service was offered to them, Art. 33 GDPR applies | **72 hours** after you know (Art. 33); the people affected without undue delay when the risk is high (Art. 34) | Without an establishment in the EU there is no single lead authority: the authority of each country where affected people live (EDPB Guidelines 9/2022). Take advice before filing |
| **Suppliers** | When their credential or service was involved | At once | Supabase: `https://supabase.com/support`. Twilio: `https://help.twilio.com`. Brevo: `https://help.brevo.com`. Cloudflare: support in the dashboard. GitHub (a secret in a public repository): rotate first; `https://support.github.com` only to remove cached views. Apple and Google, if a store key was involved: their developer contact pages (case D) |
| **The reporter** | Always | Within two working days, and again when it is fixed | A reply: what you found, what changed, thanks |

**What the FDPIC notice holds** (Art. 15 of the Data Protection Ordinance; the form asks for the
same): the kind of breach; when it happened and for how long; which kinds of personal data and
roughly how many records; which groups of people and roughly how many; the consequences and risks
for them; what you did and what you will do; a contact (`feedback@tourenbuddy.ch`). Send what you
know now and add the rest later: do not wait until everything is known. Keep your note and the
notice for at least two years.

**The notice to affected users.** Fill in every gap in square brackets from your note; send in the user's
language (the account's language is `user_profile.locale`).

> **Subject:** Security notice about your TourenBuddy account
>
> On [date] we found that [what happened, in one sentence, without technical terms]. This
> concerned [which of your data: for example your name and phone number]. It did not concern
> [what was not affected: for example your password or your tours].
>
> We closed the gap on [date] and [what else was done].
>
> What you can do: [the one concrete thing, or "You do not need to do anything."]
>
> We are sorry. If you have questions, write to feedback@tourenbuddy.ch.
>
> Selim Kälin, TourenBuddy

> **Betreff:** Sicherheitshinweis zu deinem TourenBuddy-Konto
>
> Am [Datum] haben wir festgestellt, dass [was passiert ist, in einem Satz, ohne Fachbegriffe].
> Betroffen waren [welche deiner Daten: zum Beispiel dein Name und deine Telefonnummer]. Nicht
> betroffen waren [was nicht betroffen war: zum Beispiel dein Passwort oder deine Touren].
>
> Wir haben die Lücke am [Datum] geschlossen und [was sonst getan wurde].
>
> Was du tun kannst: [die eine konkrete Sache, oder «Du musst nichts tun.»]
>
> Es tut uns leid. Bei Fragen schreib an feedback@tourenbuddy.ch.
>
> Selim Kälin, TourenBuddy

## Afterwards

1. Close the note with what happened, when, what was affected, what was done and who was told.
   Keep it with the evidence for at least two years.
2. A pull request that makes the same thing impossible or visible: a test, a switch, a line in
   [security.md](./security.md) under "found and fixed".
3. Correct this page where it was wrong or slow.
