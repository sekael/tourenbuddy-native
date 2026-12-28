import type { Env } from './config'
import { jsonResponse, secretMatches } from './config'

/** `off`: that part has no credential here (the local review stack sends no mail and no SMS). */
type Check = 'ok' | 'failed' | 'off'

const TIMEOUT_MS = 5000

/** Whether a supplier accepts our credential: any 2xx. Why it did not stays in the log. */
async function answers(url: string, headers: Record<string, string>): Promise<Check> {
  const host = new URL(url).host
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok)
      console.error(`[health] ${host} answered ${res.status}`)
    return res.ok ? 'ok' : 'failed'
  }
  catch (err) {
    console.error(`[health] ${host}: ${(err as Error).message}`)
    return 'failed'
  }
}

/**
 * GET /health, for the scheduled check (.github/workflows/health.yml; docs/security.md, O6): that
 * this Worker runs, that the database answers its key, and that Brevo and Twilio still accept
 * theirs. Those are what sign-in codes, push and mail need. It reads nothing about a user: one
 * profile id, the Brevo account, the Twilio messaging service. A send that fails for one
 * recipient is not seen here, only in the log.
 */
export async function handleHealth(request: Request, env: Env): Promise<Response> {
  // The caller first, as for the hooks: without the secret nobody learns what is set or failing,
  // and nobody can make the Worker call its suppliers.
  const given = (request.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
  if (!env.HEALTH_SECRET || !secretMatches(given, env.HEALTH_SECRET))
    return jsonResponse(401, { error: 'unauthorized' })

  const [database, mail, sms] = await Promise.all([
    env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
      ? answers(`${env.SUPABASE_URL}/rest/v1/user_profile?select=id&limit=1`, {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        })
      : 'off' as const,
    env.BREVO_API_KEY
      ? answers('https://api.brevo.com/v3/account', { 'api-key': env.BREVO_API_KEY })
      : 'off' as const,
    env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_MESSAGING_SERVICE_SID
      ? answers(`https://messaging.twilio.com/v1/Services/${env.TWILIO_MESSAGING_SERVICE_SID}`, {
          Authorization: `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}`,
        })
      : 'off' as const,
  ])
  const checks = { database, mail, sms }
  const ok = !Object.values(checks).includes('failed')
  return jsonResponse(ok ? 200 : 503, { ok, checks })
}
