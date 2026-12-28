import { beforeEach, describe, expect, it, vi } from 'vitest'
import worker from '../src/index'

const ENV = {
  HEALTH_SECRET: 'health-secret',
  SUPABASE_URL: 'https://db.example.com',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
  BREVO_API_KEY: 'brevo-key',
  TWILIO_ACCOUNT_SID: 'AC123',
  TWILIO_AUTH_TOKEN: 'token',
  TWILIO_MESSAGING_SERVICE_SID: 'MG123',
}

function health(secret?: string, method = 'GET') {
  return new Request('https://worker.example.com/health', {
    method,
    headers: secret ? { Authorization: `Bearer ${secret}` } : {},
  })
}

const calls = () => (fetch as ReturnType<typeof vi.fn>).mock.calls as [string, { headers: Record<string, string> }][]

describe('health route', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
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
    expect(await res.json()).toEqual({ ok: true, checks: { database: 'ok', mail: 'ok', sms: 'ok' } })
    const byHost = Object.fromEntries(calls().map(([url, init]) => [new URL(url).host, { url, headers: init.headers }]))
    expect(byHost['db.example.com'].url).toBe('https://db.example.com/rest/v1/user_profile?select=id&limit=1')
    expect(byHost['db.example.com'].headers.apikey).toBe('service-key')
    expect(byHost['api.brevo.com'].headers['api-key']).toBe('brevo-key')
    expect(byHost['messaging.twilio.com'].url).toBe('https://messaging.twilio.com/v1/Services/MG123')
    expect(byHost['messaging.twilio.com'].headers.Authorization).toBe(`Basic ${btoa('AC123:token')}`)
  })

  it('answers 503 and names the part when a supplier refuses our credential', async () => {
    globalThis.fetch = vi.fn(async (url: string) =>
      new Response('{}', { status: url.includes('brevo') ? 401 : 200 })) as never
    const res = await worker.fetch(health('health-secret'), ENV as never)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ ok: false, checks: { database: 'ok', mail: 'failed', sms: 'ok' } })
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
    expect(await res.json()).toEqual({ ok: true, checks: { database: 'ok', mail: 'off', sms: 'off' } })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('is a GET route only: a POST to /health never reaches the checks', async () => {
    const res = await worker.fetch(health('health-secret', 'POST'), ENV as never)
    expect(res.status).not.toBe(200)
    expect(fetch).not.toHaveBeenCalled()
  })
})
