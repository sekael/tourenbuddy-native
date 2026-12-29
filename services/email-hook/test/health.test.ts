import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker from '../src/index'

const ENV = {
  HEALTH_SECRET: 'health-secret',
  SUPABASE_URL: 'https://db.example.com',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
  BREVO_API_KEY: 'brevo-key',
  SEND_EMAIL_HOOK_SECRET: 'v1,whsec_mail',
  BREVO_TEMPLATE_EN: '1',
  BREVO_TEMPLATE_DE: '2',
  SEND_SMS_HOOK_SECRET: 'v1,whsec_sms',
  TWILIO_ACCOUNT_SID: 'AC123',
  TWILIO_AUTH_TOKEN: 'token',
  TWILIO_MESSAGING_SERVICE_SID: 'MG123',
  NOTIFY_WEBHOOK_SECRET: 'notify-secret',
  VAPID_PUBLIC_KEY: 'vapid-public',
  VAPID_PRIVATE_KEY: 'vapid-private',
  VAPID_SUBJECT: 'mailto:no-reply@example.com',
  BREVO_TEMPLATE_FRIEND_RECEIVED_EN: '3',
  BREVO_TEMPLATE_FRIEND_RECEIVED_DE: '4',
  BREVO_TEMPLATE_FRIEND_RESPONDED_EN: '5',
  BREVO_TEMPLATE_FRIEND_RESPONDED_DE: '6',
  BREVO_TEMPLATE_TOUR_UPDATES_EN: '7',
  BREVO_TEMPLATE_TOUR_UPDATES_DE: '8',
  BREVO_TEMPLATE_TOUR_INTEREST_EN: '9',
  BREVO_TEMPLATE_TOUR_INTEREST_DE: '10',
  BREVO_TEMPLATE_TOUR_LINK_DELETED_EN: '11',
  BREVO_TEMPLATE_TOUR_LINK_DELETED_DE: '12',
}

function health(secret?: string, method = 'GET') {
  return new Request('https://worker.example.com/health', {
    method,
    headers: secret ? { Authorization: `Bearer ${secret}` } : {},
  })
}

const calls = () => (fetch as ReturnType<typeof vi.fn>).mock.calls as [string, { headers: Record<string, string> }][]

const NOW = Date.parse('2026-12-28T12:00:00Z')
const hoursAgo = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString()

/** Every supplier answers 200; the backup record holds `rows`. `status` overrides one host's answer. */
function suppliers(rows: unknown = [{ finished_at: hoursAgo(5) }], status: (url: string) => number = () => 200) {
  return vi.fn(async (url: string) =>
    new Response(JSON.stringify(url.includes('/backup_log') ? rows : {}), { status: status(url) })) as never
}

describe('health route', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    globalThis.fetch = suppliers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('answers 401 without the secret and calls no supplier', async () => {
    const res = await worker.fetch(health(), ENV as never)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'unauthorized' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('answers 401 to a wrong secret, also to a prefix of the right one', async () => {
    expect((await worker.fetch(health('wrong'), ENV as never)).status).toBe(401)
    expect((await worker.fetch(health('health-secre'), ENV as never)).status).toBe(401)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('answers 401 to everybody while no secret is set, also to an empty one', async () => {
    const env = { ...ENV, HEALTH_SECRET: undefined }
    expect((await worker.fetch(health(), env as never)).status).toBe(401)
    expect((await worker.fetch(health('health-secret'), env as never)).status).toBe(401)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('asks the database, Brevo and Twilio with their own credentials', async () => {
    const res = await worker.fetch(health('health-secret'), ENV as never)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      ok: true,
      checks: { database: 'ok', mail: 'ok', sms: 'ok', notifications: 'ok' },
      backup: { state: 'ok', ageHours: 5 },
    })
    const byHost = Object.fromEntries(calls()
      .filter(([url]) => !url.includes('/backup_log'))
      .map(([url, init]) => [new URL(url).host, { url, headers: init.headers }]))
    expect(byHost['db.example.com'].url).toBe('https://db.example.com/rest/v1/user_profile?select=id&limit=1')
    expect(byHost['db.example.com'].headers.apikey).toBe('service-key')
    expect(byHost['api.brevo.com'].headers['api-key']).toBe('brevo-key')
    expect(byHost['messaging.twilio.com'].url).toBe('https://messaging.twilio.com/v1/Services/MG123')
    expect(byHost['messaging.twilio.com'].headers.Authorization).toBe(`Basic ${btoa('AC123:token')}`)
  })

  it('answers 503 and names the part when a supplier refuses our credential', async () => {
    globalThis.fetch = suppliers(undefined, url => url.includes('brevo') ? 401 : 200)
    const res = await worker.fetch(health('health-secret'), ENV as never)
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ ok: false, checks: { database: 'ok', mail: 'failed', sms: 'ok' } })
  })

  /** Brevo accepts the key and reports `plan`; everything else answers 200. */
  const brevoAccount = (plan: unknown) => vi.fn(async (url: string) =>
    new Response(JSON.stringify(
      url.includes('/backup_log') ? [{ finished_at: hoursAgo(5) }] : url.includes('brevo') ? { plan } : {},
    ), { status: 200 })) as never

  // #100: the key was fine and the check green while no sign-in mail could be sent.
  it('answers 503 when Brevo accepts the key but has no sends left', async () => {
    globalThis.fetch = brevoAccount([{ type: 'free', creditsType: 'sendLimit', credits: 0 }, { type: 'sms', credits: 15 }])
    const res = await worker.fetch(health('health-secret'), ENV as never)
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ ok: false, checks: { database: 'ok', mail: 'failed', sms: 'ok' } })
    expect(console.error).toHaveBeenCalledWith('[health] api.brevo.com: no send credits left')
  })

  it.each([
    ['sends are left', [{ type: 'free', creditsType: 'sendLimit', credits: 250 }]],
    ['only the SMS credits are used up', [{ type: 'free', credits: 3 }, { type: 'sms', credits: 0 }]],
    ['one of two mail plans still has sends', [{ type: 'free', credits: 0 }, { type: 'payAsYouGo', credits: 40 }]],
    ['the answer lists no plan', undefined],
    ['the plan carries no number', [{ type: 'subscription' }]],
  ])('counts mail as ok when %s', async (_what, plan) => {
    globalThis.fetch = brevoAccount(plan)
    const res = await worker.fetch(health('health-secret'), ENV as never)
    expect(res.status).toBe(200)
    expect((await res.json() as { checks: { mail: string } }).checks.mail).toBe('ok')
  })

  it('answers 503 when the database cannot be reached, without the error text', async () => {
    globalThis.fetch = vi.fn(async (url: string) => {
      if (url.includes('db.example.com'))
        throw new Error('connect ECONNREFUSED db.example.com service-key')
      return new Response('{}', { status: 200 })
    }) as never
    const res = await worker.fetch(health('health-secret'), ENV as never)
    expect(res.status).toBe(503)
    const text = await res.text()
    expect(JSON.parse(text).checks.database).toBe('failed')
    expect(text).not.toContain('ECONNREFUSED')
    expect(text).not.toContain('service-key')
  })

  it('reports a part without a credential as off, not as failed', async () => {
    const env = { ...ENV, BREVO_API_KEY: undefined, TWILIO_AUTH_TOKEN: undefined }
    const res = await worker.fetch(health('health-secret'), env as never)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, checks: { database: 'ok', mail: 'off', sms: 'off' } })
    // The database twice (its key, the backup record), nobody else.
    expect(calls().map(([url]) => new URL(url).host)).toEqual(['db.example.com', 'db.example.com'])
  })

  // #100: Brevo and Twilio accepted their keys and the check said "ok", while a hook secret or a
  // template id was gone and every code failed. Each part is "off" without any one of its settings.
  const HOSTS = { database: 'db.example.com', mail: 'api.brevo.com', sms: 'messaging.twilio.com' }
  it.each([
    ['SUPABASE_SERVICE_ROLE_KEY', 'database'],
    ['SEND_EMAIL_HOOK_SECRET', 'mail'],
    ['BREVO_TEMPLATE_EN', 'mail'],
    ['BREVO_TEMPLATE_DE', 'mail'],
    ['SEND_SMS_HOOK_SECRET', 'sms'],
    ['TWILIO_ACCOUNT_SID', 'sms'],
    ['TWILIO_MESSAGING_SERVICE_SID', 'sms'],
    ['NOTIFY_WEBHOOK_SECRET', 'notifications'],
    ['VAPID_PRIVATE_KEY', 'notifications'],
    ['BREVO_TEMPLATE_FRIEND_RECEIVED_DE', 'notifications'],
    ['BREVO_TEMPLATE_TOUR_LINK_DELETED_EN', 'notifications'],
  ] as const)('reports the part as off when %s is not set, and names it in the log only', async (name, part) => {
    const res = await worker.fetch(health('health-secret'), { ...ENV, [name]: '' } as never)
    const text = await res.text()
    expect(JSON.parse(text).checks).toEqual({ database: 'ok', mail: 'ok', sms: 'ok', notifications: 'ok', [part]: 'off' })
    expect(text).not.toContain(name)
    expect(console.error).toHaveBeenCalledWith(`[health] ${part}: not set: ${name}`)
    // A part that cannot work is not asked about at its supplier.
    if (part !== 'notifications' && part !== 'database')
      expect(calls().map(([url]) => new URL(url).host)).not.toContain(HOSTS[part])
  })

  it('checks Twilio with the API key once one is set, as the SMS hook sends', async () => {
    const env = { ...ENV, TWILIO_API_KEY_SID: 'SK123', TWILIO_API_KEY_SECRET: 'keysecret' }
    await worker.fetch(health('health-secret'), env as never)
    const twilio = calls().find(([url]) => url.includes('twilio'))!
    expect(twilio[1].headers.Authorization).toBe(`Basic ${btoa('SK123:keysecret')}`)
  })

  it.each([
    ['three days old is still fresh', [{ finished_at: hoursAgo(72) }], { state: 'ok', ageHours: 72 }],
    ['an hour past three days is stale', [{ finished_at: hoursAgo(73) }], { state: 'stale', ageHours: 73 }],
    ['no backup at all is stale', [], { state: 'stale', ageHours: null }],
    ['a time that cannot be read proves nothing', [{ finished_at: 'soon' }], { state: 'unknown', ageHours: null }],
    ['an answer that is no list proves nothing', { message: 'boom' }, { state: 'unknown', ageHours: null }],
  ])('reports the newest backup: %s', async (_, rows, backup) => {
    globalThis.fetch = suppliers(rows)
    const res = await worker.fetch(health('health-secret'), ENV as never)
    expect((await res.json() as { backup: unknown }).backup).toEqual(backup)
  })

  it('keeps answering 200 while the backup is stale or its record is missing: a late backup is no outage', async () => {
    globalThis.fetch = suppliers([], url => url.includes('/backup_log') ? 404 : 200)
    const res = await worker.fetch(health('health-secret'), ENV as never)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      ok: true,
      checks: { database: 'ok', mail: 'ok', sms: 'ok', notifications: 'ok' },
      backup: { state: 'unknown', ageHours: null },
    })
  })

  it('is a GET route only: a POST to /health never reaches the checks', async () => {
    const res = await worker.fetch(health('health-secret', 'POST'), ENV as never)
    expect(res.status).not.toBe(200)
    expect(fetch).not.toHaveBeenCalled()
  })
})
