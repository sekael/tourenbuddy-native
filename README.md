# TourenBuddy

A tour-planning app for outdoor enthusiasts.
Pin tour objectives on the Swiss topo map, remember the friends you want to do them with, set dates, and finally complete your adventures.

This repository holds the iOS, Android and web clients, built with React Native and Expo.
They replace the Vue PWA in [`sekael/tourenbuddy_frontend_vue`](https://github.com/sekael/tourenbuddy_frontend_vue).

## Development

You need Node 24 (see `.nvmrc`), Xcode for iOS and Android Studio for Android.
The app uses native modules, so it runs in a development build, not in Expo Go.

```sh
npm install
npm run ios        # build and run the dev app on a simulator or device (generates ios/)
npm run android    # same for Android (generates android/)
npm run web        # dev server in the browser
npm start          # dev server for an installed dev build
npm run check      # lint, type check and tests; CI also runs a web export
```

Builds default to the `dev` variant ("TourenBuddy Dev", `ch.tourenbuddy.app.dev`), which installs next to the store app.
`APP_VARIANT=prod` selects the store identity ("TourenBuddy", `ch.tourenbuddy.app`), `APP_VARIANT=uat` the acceptance stage's ("UAT TourenBuddy", `ch.tourenbuddy.app.uat`; [docs/publishing.md](./docs/publishing.md), "UAT apps").
The variant changes the bundle identifier, so regenerate the native projects when you switch: `npx expo prebuild --clean`.
`ios/` and `android/` are generated from `app.config.ts` and never committed; change native settings there or in a config plugin.
Releases and store builds run on GitHub Actions and EAS: see [docs/publishing.md](./docs/publishing.md).

## Backend

The app talks to Supabase. This repository holds the backend: the schema in `supabase/`
(migrations, seed, pgTAP tests) and the Cloudflare Worker in `services/email-hook/` (auth emails,
notifications and push, calendar feed and sync, moderation, account deletion). Both deploy by hand.
Database rules: [AGENTS.md](./AGENTS.md), "Database and Worker".

Set two variables in `.env.local` (gitignored); the app refuses to start without them. A third,
optional one points at the Worker for account deletion and calendar sync; without it those actions
say they are unavailable:

```sh
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key>
EXPO_PUBLIC_NOTIFY_HOOK_URL=http://127.0.0.1:8787   # `npx wrangler dev` in services/email-hook
EXPO_PUBLIC_VAPID_PUBLIC_KEY=<public key>            # web only: Web Push, the Worker's VAPID key
```

A fourth, only for testing the update gate, replaces `https://tourenbuddy.ch/app-config.json`
(`EXPO_PUBLIC_APP_CONFIG_URL=http://127.0.0.1:8099/app-config.json`; see
`docs/manual-test-plan.md`, UPD).

- **Local stack:** Docker Desktop and the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started), then `supabase start` here (the first run pulls images).
  Write both variables for the Simulator into `.env.local`:

  ```sh
  supabase status -o env \
    --override-name api.url=EXPO_PUBLIC_SUPABASE_URL \
    --override-name auth.anon_key=EXPO_PUBLIC_SUPABASE_ANON_KEY \
    | grep '^EXPO_PUBLIC_' > .env.local
  ```

  The `grep` keeps the service role key and the JWT secret out of the app's environment.
  Sign-in codes land in Mailpit at `http://127.0.0.1:54324`; Studio is at `http://127.0.0.1:54323`.
  The URL depends on where the app runs: iOS Simulator and web `http://127.0.0.1:54321`; the Android emulator and an Android phone on USB the same after `adb reverse` (see "Android" below), otherwise `http://10.0.2.2:54321` on the emulator; any other phone your Mac's address on the same Wi-Fi (`http://192.168.x.y:54321`).
  `supabase db reset` replays every migration and `supabase/seed.sql`; `supabase test db` then runs the pgTAP suites in `supabase/tests/`.
  `config.toml` changes need `supabase stop && supabase start` (`db reset` does not reload it).
  Run `supabase start` in a checkout you keep (the main one), not in a branch's worktree: the stack reads the sign-in mail (`supabase/templates/sign-in-code.html`) from the folder it was started in. Once that folder is removed, mails in Mailpit read "Your sign-in link" and carry no code, until the next `supabase stop && supabase start` (data is kept).
- **Seeded users** (`supabase/seed.sql`, never pushed): Patrick, Jakob, Reni, Selim, Anna and Lena, `<name>@tourenbuddy.ch`, phones `+41790000001` to `…06`, with friendships, requests and tours to try every friend and tour view (the file's header lists them). Sign in with an email code from Mailpit or the password `test-password-123`; phone codes for the first three numbers are `123456`.
- **Local secrets:** `supabase/.env` (the values `config.toml` reads with `env(...)`: Brevo SMTP, the email hook secret, the Twilio placeholder token) and `services/email-hook/.dev.vars` (the Worker's, for `npx wrangler dev`; start from `.dev.vars.example`). Both are gitignored; never commit them.
  `SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN` needs a value (any, e.g. `test`) in `supabase/.env` or your shell before `supabase start`: the placeholder Twilio provider behind the test phone codes needs it.
- **Auth emails:** by default every email lands in Mailpit. To send them like production (the Worker as Send Email Hook with the Brevo templates), set `enabled = true` under `[auth.hook.send_email]` in `config.toml` (never commit the flip), put the same `SEND_EMAIL_HOOK_SECRET` into both secret files, run `npx wrangler dev` in `services/email-hook/` and restart the stack. Notification and calendar values: [services/email-hook/SETUP-NOTIFICATIONS.md](./services/email-hook/SETUP-NOTIFICATIONS.md).
- **Worker:** `cd services/email-hook && npm install`, then `npx wrangler dev` (port 8787) or `npm test`. It is its own package: its dependencies stay out of the app's `node_modules`. Deploy: `npx wrangler@latest deploy` there, by hand after review.
- **Database changes:** `supabase migration new <name>`, apply locally, test; CI runs the pgTAP suites on the pull request and pushes the migration to the UAT project after the merge, then the owner runs `supabase db push --remote` ([AGENTS.md](./AGENTS.md), "Database and Worker").
- **Hosted project:** the project URL and anon key from the Supabase dashboard (Project Settings → API).
- **Passwords and passkeys** need the auth settings in `supabase/config.toml` (email confirmations, minimum password length 8, passkeys for `tourenbuddy.ch`): [docs/publishing.md](./docs/publishing.md), "Supabase auth".
  Passkeys also need the association file online at `https://tourenbuddy.ch/.well-known/`, even against the local stack, and Face ID in the Simulator.
  Xcode 27's Device Hub has no Face ID menu (Simulator.app had Features → Face ID); enroll once, then send a matching face each time the gray Face ID icon waits:

  ```sh
  xcrun simctl spawn booted notifyutil -s com.apple.BiometricKit.enrollmentChanged 1
  xcrun simctl spawn booted notifyutil -p com.apple.BiometricKit.enrollmentChanged
  xcrun simctl spawn booted notifyutil -p com.apple.BiometricKit_Sim.pearl.match   # nomatch: a failed scan
  ```

  The Simulator's password AutoFill only offers the Passwords list, never the account above the keyboard: check saving and AutoFill on a device ([docs/publishing.md](./docs/publishing.md), "Device checks before review").

`EXPO_PUBLIC_*` values are compiled into the app, so restart the dev server with `npm start -- --clear` after changing them.
Releases get them from EAS environment variables and GitHub secrets: see [docs/publishing.md](./docs/publishing.md).

## Security

- **Found a vulnerability?** [SECURITY.md](./SECURITY.md): write to `feedback@tourenbuddy.ch`.
- **An incident is happening** (a leaked key, a user seeing another's data, an attack):
  [docs/incident-response.md](./docs/incident-response.md). Its first screen says what to do first.
- **Going live with the risk assessment** (#129), step by step:
  [docs/go-live-risk-assessment.md](./docs/go-live-risk-assessment.md).
- **What protects users' data,** the risk assessment, each supplier's requirements and how
  vulnerable libraries are reported: [docs/security.md](./docs/security.md).
  `node scripts/audit.mjs` checks the three lockfiles for known vulnerabilities, as CI does every
  weekday.

## Android

Android comes after iOS: keep it building and correct, try changes on the emulator, and check a phone before a release.
`npm run android` builds the development build (`ch.tourenbuddy.app.dev`) and installs it on the running emulator or the connected phone; with several, `npm run android -- --device` asks which.

- **Emulator:** Android Studio → Device Manager → create a virtual device (a Pixel, the newest Android, a **Google Play** system image: push needs Play services), start it, then `npm run android`.
  The first build generates `android/` and takes several minutes; after that, `npm start` is enough until native code or `app.config.ts` changes.
- **Phone on USB:** Settings → About phone → tap Build number seven times; Settings → System → Developer options → USB debugging on.
  Plug it in, allow the computer on the phone, check that `adb devices` lists it, then `npm run android -- --device`.
- **Local backend from either:** `127.0.0.1` on the device is the device itself.
  Forward the stack's ports to the Mac, so the `.env.local` the Simulator uses works unchanged. Run this again after each emulator start or replug:

  ```sh
  adb reverse tcp:54321 tcp:54321   # Supabase
  adb reverse tcp:8787 tcp:8787     # Worker (`npx wrangler dev`)
  ```

  With an emulator and a phone connected at the same time, add `-s <serial>` from `adb devices`. Expo forwards the dev server's port (8081) on its own.
- **Before a release:** a release build on a phone and the Play internal track, against the hosted backend: [docs/publishing.md](./docs/publishing.md), "Android (later)".
  Development builds allow plain `http://`, but release builds do not, so they never reach the local stack.

## Platforms (target)

- **iOS 26** or later, with Liquid Glass and no fallback look
- **Android 7** or later, with Material 3 Expressive
- **Web** in the browser: online only, with a side-panel layout on desktop (≥ 1024 px)

## Branches and related repositories

- `main`: the app.
- `spike/route-gate`: Phase 0 feasibility spikes ([#367](https://github.com/sekael/tourenbuddy_frontend_vue/issues/367)). Throwaway code, never merged.
- The backend (Supabase schema and migrations, the `email-hook` Cloudflare Worker, ski-route data) moved here from `sekael/tourenbuddy_frontend_vue` (change `move-backend`); new issues are filed here.

## Disclaimer

Most of the code in this repository is generated with Claude Code.
The agent configuration is in [AGENTS.md](./AGENTS.md).

Up to release 1.5.0, changes went through specification-driven development with OpenSpec. Since 2026-12-14 the project no longer writes or maintains OpenSpec proposals and changes (owner's decision).
Each change is described by its issue and its pull request instead.
`openspec/` stays as a record of the earlier specs and changes and is not updated, so a spec there may no longer match the app.
