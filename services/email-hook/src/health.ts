import type { Env } from './config'
import { jsonResponse, secretMatches } from './config'
import { twilioAuthorization } from './sms'

/** `off`: that part has no credential here (the local review stack sends no mail and no SMS). */
type Check = 'ok' | 'failed' | 'off'

const TIMEOUT_MS = 5000

/**
 * What each part cannot work without. A key its supplier accepts is not enough: without the hook
 * secret or a template id every code fails all the same, and the check said "ok" (#100). A part
 * with one of them unset is "off" and its supplier is not asked. The names go to the log, never
 * into the answer. APNs and FCM are optional by design (config.ts: that platform is skipped) and
 * not listed.
 */
const NEEDS = {
  database: ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'],
  mail: ['BREVO_API_KEY', 'SEND_EMAIL_HOOK_SECRET', 'BREVO_TEMPLATE_EN', 'BREVO_TEMPLATE_DE'],
  sms: ['SEND_SMS_HOOK_SECRET', 'TWILIO_ACCOUNT_SID', 'TWILIO_MESSAGING_SERVICE_SID'],
  notifications: [
    'NOTIFY_WEBHOOK_SECRET',
    'VAPID_PUBLIC_KEY',
    'VAPID_PRIVATE_KEY',
    'VAPID_SUBJECT',
    'BREVO_TEMPLATE_FRIEND_RECEIVED_EN',
    'BREVO_TEMPLATE_FRIEND_RECEIVED_DE',
    'BREVO_TEMPLATE_FRIEND_RESPONDED_EN',
    'BREVO_TEMPLATE_FRIEND_RESPONDED_DE',
    'BREVO_TEMPLATE_TOUR_UPDATES_EN',
    'BREVO_TEMPLATE_TOUR_UPDATES_DE',
    'BREVO_TEMPLATE_TOUR_INTEREST_EN',
    'BREVO_TEMPLATE_TOUR_INTEREST_DE',
    'BREVO_TEMPLATE_TOUR_LINK_DELETED_EN',
    'BREVO_TEMPLATE_TOUR_LINK_DELETED_DE',
  ],
} as const satisfies Record<string, readonly (keyof Env)[]>

function isSet(env: Env, part: keyof typeof NEEDS): boolean {
  const unset = NEEDS[part].filter(name => !env[name])
  if (unset.length > 0)
    console.error(`[health] ${part}: not set: ${unset.join(', ')}`)
  return unset.length === 0
}

/** Older than this, the newest backup is stale: three days, so a Mac left off over a weekend raises no alert. */
const BACKUP_MAX_AGE_HOURS = 72

/** `unknown`: the record could not be read. `off`: no database credential here. */
interface Backup {
  state: 'ok' | 'stale' | 'unknown' | 'off'
  /** Whole hours since the newest backup finished; null without one. */
  ageHours: number | null
}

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
 * Brevo: the key is accepted and the account can still send. Its account answer lists what is left
 * to send (`plan[].credits`, "remaining credits"; the `sms` entry is not ours): with nothing left
 * every sign-in mail fails although the key is fine (#100). An answer without that list counts as
 * able to send: the key was accepted, and an unknown shape is no outage.
 */
async function mailAnswers(apiKey: string): Promise<Check> {
  try {
    const res = await fetch('https://api.brevo.com/v3/account', {
      headers: { 'api-key': apiKey },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) {
      console.error(`[health] api.brevo.com answered ${res.status}`)
      return 'failed'
    }
    const account = await res.json().catch(() => null) as { plan?: { type?: string, credits?: number }[] } | null
    const mailPlans = (Array.isArray(account?.plan) ? account.plan : []).filter(p => p?.type !== 'sms')
    if (mailPlans.length > 0 && mailPlans.every(p => typeof p.credits === 'number' && p.credits <= 0)) {
      console.error('[health] api.brevo.com: no send credits left')
      return 'failed'
    }
    return 'ok'
  }
  catch (err) {
    console.error(`[health] api.brevo.com: ${(err as Error).message}`)
    return 'failed'
  }
}

/**
 * How old the newest finished backup is: `public.backup_log`, one row per run of
 * scripts/db-backup/backup.sh on the owner's Mac. Read by the daily "Backup check" workflow; it is
 * no part of `ok`, so a late backup never fails the 15-minute check.
 */
async function newestBackup(env: Env): Promise<Backup> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)
    return { state: 'off', ageHours: null }
  try {
    const res = await fetch(
      `${env.SUPABASE_URL}/rest/v1/backup_log?select=finished_at&order=finished_at.desc&limit=1`,
      {
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    )
    if (!res.ok) {
      console.error(`[health] backup_log answered ${res.status}`)
      return { state: 'unknown', ageHours: null }
    }
    const [newest] = await res.json() as { finished_at: string }[]
    if (!newest)
      return { state: 'stale', ageHours: null }
    const ageHours = Math.floor((Date.now() - Date.parse(newest.finished_at)) / 3_600_000)
    // An unreadable time is no proof of a backup.
    if (!Number.isFinite(ageHours))
      return { state: 'unknown', ageHours: null }
    return { state: ageHours <= BACKUP_MAX_AGE_HOURS ? 'ok' : 'stale', ageHours }
  }
  catch (err) {
    console.error(`[health] backup_log: ${(err as Error).message}`)
    return { state: 'unknown', ageHours: null }
  }
}

/**
 * GET /health, for the scheduled check (.github/workflows/health.yml; docs/security.md, O6): that
 * this Worker runs, that the database answers its key, that Brevo and Twilio still accept theirs,
 * that Brevo has sends left, and that every setting a code or a notification needs is there
 * (`NEEDS`). Those are what sign-in codes, push and mail need. It reads nothing about a user: one
 * profile id, the Brevo account, the Twilio messaging service. A send that fails for one
 * recipient is not seen here, only in the log. Beside those four, `backup` says how old the newest
 * database backup is.
 */
export async function handleHealth(request: Request, env: Env): Promise<Response> {
  // The caller first, as for the hooks: without the secret nobody learns what is set or failing,
  // and nobody can make the Worker call its suppliers.
  const given = (request.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
  if (!env.HEALTH_SECRET || !secretMatches(given, env.HEALTH_SECRET))
    return jsonResponse(401, { error: 'unauthorized' })

  const twilio = twilioAuthorization(env)
  if (!twilio)
    console.error('[health] sms: not set: TWILIO_AUTH_TOKEN, or TWILIO_API_KEY_SID with TWILIO_API_KEY_SECRET')
  const [database, mail, sms, backup] = await Promise.all([
    isSet(env, 'database')
      ? answers(`${env.SUPABASE_URL}/rest/v1/user_profile?select=id&limit=1`, {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        })
      : 'off' as const,
    isSet(env, 'mail') ? mailAnswers(env.BREVO_API_KEY) : 'off' as const,
    // With what the SMS hook sends with: the API key if one is set, else the Auth Token.
    isSet(env, 'sms') && twilio
      ? answers(`https://messaging.twilio.com/v1/Services/${env.TWILIO_MESSAGING_SERVICE_SID}`, {
          Authorization: twilio,
        })
      : 'off' as const,
    newestBackup(env),
  ])
  // Notifications have no supplier of their own to ask (push goes to each device's service): only
  // whether what they are accepted, signed and mailed with is there.
  const notifications: Check = isSet(env, 'notifications') ? 'ok' : 'off'
  const checks = { database, mail, sms, notifications }
  const ok = !Object.values(checks).includes('failed')
  return jsonResponse(ok ? 200 : 503, { ok, checks, backup })
}
