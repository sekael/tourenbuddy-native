# Setup: phone codes in the user's language (Send SMS hook)

Until this is set up, Supabase texts the phone code itself, in the one language its SMS settings
hold (German). The Worker's Send SMS hook (`POST /sms`, `src/sms.ts`, #91) texts it in the
language the user's app runs in, German or English, through Twilio's Messages API. The apps keep
that language in the user's auth metadata (`user_metadata.locale`), as they do for the email code.

The SMS reads:

```text
Your TourenBuddy code: 123456

@tourenbuddy.ch #123456
```

or `Dein TourenBuddy-Code: 123456`. The last line binds the code to the web app's domain, so
Safari and Chrome offer it to autofill. The texts are `TEXT` in `src/sms.ts`.

Do this after the pull request that added the hook is merged: the Worker deploys from your
checkout. Nothing changes for users until step 3.

## 1. Twilio values

Supabase dashboard → Authentication → Sign In / Providers → **Phone** shows what production sends
SMS with today:

- **Twilio, with a Message Service SID:** reuse the Account SID, the Auth Token and the Message
  Service SID shown there.
- **Twilio Verify:** Verify sends its own text and can't send ours. In the Twilio console:
  Messaging → Services → **Create Messaging Service**, then add a sender that reaches Swiss
  numbers (the alphanumeric sender `TourenBuddy`, or a phone number). Note its SID (`MG…`). The
  Account SID and Auth Token are on the console's home page (Account Info).

## 2. The Worker's Twilio secrets, then deploy

```bash
cd services/email-hook
npx wrangler@latest secret put TWILIO_ACCOUNT_SID
npx wrangler@latest secret put TWILIO_AUTH_TOKEN
npx wrangler@latest secret put TWILIO_MESSAGING_SERVICE_SID   # MG…
npx wrangler@latest deploy
```

Until step 3 nothing calls `/sms`, so these change nothing for users yet.

## 3. The hook and its secret

Do this at a quiet time: from creating the hook until its secret is in the Worker, about a minute,
phone codes fail ("The code could not be sent").

1. Supabase dashboard → Authentication → **Auth Hooks** → Add hook → **Send SMS hook**, type
   **HTTPS**.
2. URL: `<worker url>/sms`. The Worker URL is the value of `EXPO_PUBLIC_NOTIFY_HOOK_URL` (EAS) and
   `NOTIFY_HOOK_URL` (Pages), and `wrangler deploy` prints it.
3. **Generate secret**, copy it, and create the hook.
4. Right away, put the secret into the Worker, pasted as Supabase shows it (`v1,whsec_…`; the
   Worker drops the `v1,` the webhook library can't read):

   ```bash
   npx wrangler@latest secret put SEND_SMS_HOOK_SECRET
   ```

## 4. Check it

Use a test account, not your own. Removing a phone ends all of that account's friendships, and a
number belongs to one account only, so pick a number no account holds.

1. In the app, Profil → Sprache: **English**. Profile → your card → add the phone number. Expect
   "Your TourenBuddy code: …".
2. Sprache: **Deutsch**, remove the phone, add it again. Expect "Dein TourenBuddy-Code: …".

No SMS? `npx wrangler@latest tail` (in `services/email-hook`) shows `[sms] Twilio error …`; Twilio
console → Monitor → Logs → Messaging shows what Twilio did with it. The app says "The code could not
be sent" when the hook fails.

## An API key in place of the Auth Token

The Auth Token is the Twilio account's master credential: whoever has it can do everything the
account can, and replacing it means changing it everywhere at once. An API key sends SMS just as
well and can be deleted alone (docs/security.md, O7). The Worker uses the key when both of its
secrets are set, and the Auth Token otherwise, so nothing changes until the last command below,
and codes keep arriving throughout. Do it after the Worker with this change is deployed.

1. Twilio console → Account → **API keys & tokens** → Create API key. Name `tourenbuddy-worker`,
   type **Standard** (a Restricted key that may only send would fail the health check, which reads
   the Messaging Service). Copy the SID (`SK…`) and the secret: Twilio shows the secret once.
2. Put both into the Worker:

   ```bash
   cd services/email-hook
   npx wrangler@latest secret put TWILIO_API_KEY_SID      # SK…
   npx wrangler@latest secret put TWILIO_API_KEY_SECRET
   ```

3. Check that Twilio accepts the key: GitHub → Actions → **Health check** → Run workflow must be
   green (its `sms` part now asks with the key), and one phone code must arrive (section 4 above,
   with a test account).
4. Only then take the Auth Token out of the Worker:

   ```bash
   npx wrangler@latest secret delete TWILIO_AUTH_TOKEN
   ```

   Run the health check once more. `TWILIO_ACCOUNT_SID` stays: it is part of the address the
   Worker sends to.

Back to the Auth Token: `secret put TWILIO_AUTH_TOKEN`, then `secret delete TWILIO_API_KEY_SECRET`.
Supabase's own phone settings keep the Auth Token: Supabase accepts nothing else there, and it is
what sends when the hook is switched off. A leaked key: docs/incident-response.md, "Credentials".

## Rolling back

Supabase dashboard → Authentication → Auth Hooks → turn the Send SMS hook **off**. Supabase then
texts through its provider again, in German. The Worker's secrets can stay.

## Locally

The hook stays off on the local stack (`[auth.hook.send_sms]` is commented out in
`supabase/config.toml`): the test numbers in `[auth.sms.test_otp]` never reach a hook or a
provider. To try the Worker's route by hand, `npx wrangler dev` and the tests in `test/sms.test.ts`
(`npm test`) cover it.
