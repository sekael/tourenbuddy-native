import type { Env } from './config'
import { Webhook } from 'standardwebhooks'
import { jsonResponse, resolveLocale } from './config'

interface SendSmsPayload {
  user: {
    /** Digits without "+", as Supabase Auth keeps them. */
    phone?: string
    /** A phone change texts the new number; Auth sets it before calling the hook. */
    new_phone?: string
    user_metadata?: { locale?: string }
  }
  sms: { otp: string }
}

const TEXT = {
  de: (code: string) => `Dein TourenBuddy-Code: ${code}`,
  en: (code: string) => `Your TourenBuddy code: ${code}`,
}

/**
 * The Worker's sign-in to Twilio, as a Basic `Authorization` value, or null without one. An API key
 * when both of its parts are set, the account's Auth Token otherwise: so setting the key changes
 * nothing until it is complete, and removing it falls back (docs/security.md, O7).
 */
export function twilioAuthorization(env: Env): string | null {
  if (env.TWILIO_API_KEY_SID && env.TWILIO_API_KEY_SECRET)
    return `Basic ${btoa(`${env.TWILIO_API_KEY_SID}:${env.TWILIO_API_KEY_SECRET}`)}`
  if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN)
    return `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}`
  return null
}

/** The hook's error shape, as Supabase Auth reads it. */
function hookError(status: number, message: string): Response {
  return jsonResponse(status, { error: { http_code: status, message } })
}

/**
 * POST /sms: Supabase Auth's Send SMS hook (#91). The phone code in the user's language
 * (`user_metadata.locale`, which the apps keep in step with the app's language, as for the email
 * code), sent through Twilio's Messages API. The last line binds the code to the web app's domain,
 * so Safari and Chrome offer it to autofill. Test numbers (`[auth.sms.test_otp]`) never reach
 * the hook.
 */
export async function handleSmsHook(request: Request, env: Env): Promise<Response> {
  // The caller first, as for the email hook: the Twilio settings are looked at after the signature.
  if (!env.SEND_SMS_HOOK_SECRET)
    return hookError(500, 'missing_configuration')

  const body = await request.text()
  try {
    // Supabase shows the secret as `v1,whsec_<base64>`; the library takes it without the `v1,`.
    new Webhook(env.SEND_SMS_HOOK_SECRET.replace(/^v1,/, '')).verify(body, {
      'webhook-id': request.headers.get('webhook-id') ?? '',
      'webhook-timestamp': request.headers.get('webhook-timestamp') ?? '',
      'webhook-signature': request.headers.get('webhook-signature') ?? '',
    })
  }
  catch {
    return hookError(401, 'invalid_signature')
  }

  const authorization = twilioAuthorization(env)
  if (!env.TWILIO_ACCOUNT_SID || !authorization || !env.TWILIO_MESSAGING_SERVICE_SID)
    return hookError(500, 'missing_configuration')

  let payload: SendSmsPayload
  try {
    payload = JSON.parse(body) as SendSmsPayload
  }
  catch {
    return hookError(400, 'invalid_json')
  }

  const to = payload.user?.new_phone || payload.user?.phone
  const code = payload.sms?.otp
  if (!to || !code)
    return hookError(400, 'missing_phone_or_code')

  const locale = resolveLocale(payload.user.user_metadata?.locale)
  const host = new URL(env.APP_URL ?? 'https://tourenbuddy.ch').host
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`,
    {
      method: 'POST',
      headers: {
        'Authorization': authorization,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        To: `+${to.replace(/^\+/, '')}`,
        MessagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID,
        Body: `${TEXT[locale](code)}\n\n@${host} #${code}`,
      }),
    },
  )
  if (!res.ok) {
    console.error(`[sms] Twilio error ${res.status}: ${await res.text()}`)
    return hookError(502, 'sms_delivery_failed')
  }
  return jsonResponse(200)
}
