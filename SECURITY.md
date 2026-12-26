# Security policy

## Report a vulnerability

Write to **feedback@tourenbuddy.ch**, in English or German. If this repository's Security tab
offers "Report a vulnerability", you can use that instead: it opens a private report only the
maintainer sees. Please do not open a public issue for something others could exploit.

Say what you found, where (the app and its version, the website, or the code), and how to see it
happen. A screenshot or the request that shows it helps.

What happens next:

- You get an answer within two working days, and another when it is fixed.
- The fix is credited to you in its pull request, if you want that.
- There is no bug bounty: TourenBuddy is a small, free project.

## What is in scope

- The TourenBuddy apps for iOS and Android, and the web app at `https://tourenbuddy.ch`.
- The backend in this repository: the database rules in `supabase/` and the Worker in
  `services/email-hook/`.

Supported versions: the newest release in the stores and the website as it is live.

## When you test

- Use your own accounts and your own data. If you reach another person's data, stop there and
  report it; do not keep, share or change it.
- Do not disturb the service: no floods, no automated sign-ups, no bulk SMS or mail.
- Do not test against other people or their devices, and no social engineering.

Research that stays inside these lines is welcome.

## How the project handles security

What protects users' data, the last risk assessment and the open points:
[docs/security.md](./docs/security.md). What the maintainer does when something goes wrong:
[docs/incident-response.md](./docs/incident-response.md).
