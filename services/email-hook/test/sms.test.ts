import { Webhook } from 'standardwebhooks'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import worker from '../src/index'

const ENV = {
  SEND_SMS_HOOK_SECRET: 'v1,whsec_dGVzdHNlY3JldA==',
  TWILIO_ACCOUNT_SID: 'AC123',
  TWILIO_AUTH_TOKEN: 'token',
  TWILIO_MESSAGING_SERVICE_SID: 'MG123',
}

vi.mock('standardwebhooks', () => ({
  Webhook: vi.fn().mockImplementation(class {
    verify = vi.fn()
  }),
}))

function smsRequest(body: unknown) {
  return new Request('https://worker.example.com/sms', {
    method: 'POST',
    headers: { 'webhook-id': 'id', 'webhook-timestamp': '1', 'webhook-signature': 'v1,sig' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

const sent = () => new URLSearchParams((fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body)

describe('send SMS hook', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('{}', { status: 201 }))
  })

  it('texts a phone change to the new number, in German for a German user', async () => {
    const res = await worker.fetch(
      smsRequest({
        user: { phone: '41790000001', new_phone: '41790000002', user_metadata: { locale: 'de' } },
        sms: { otp: '123456' },
      }),
      ENV as never,
    )
    expect(res.status).toBe(200)
    expect(sent().get('To')).toBe('+41790000002')
    expect(sent().get('Body')).toBe('Dein TourenBuddy-Code: 123456\n\n@tourenbuddy.ch #123456')
    expect(sent().get('MessagingServiceSid')).toBe('MG123')
    // The secret as Supabase shows it, `v1,` dropped: the library would fail to decode it.
    expect(Webhook).toHaveBeenCalledWith('whsec_dGVzdHNlY3JldA==')
  })

  it('falls back to English for a user without a known language', async () => {
    await worker.fetch(
      smsRequest({ user: { phone: '41790000001', user_metadata: { locale: 'fr' } }, sms: { otp: '654321' } }),
      ENV as never,
    )
    expect(sent().get('To')).toBe('+41790000001')
    expect(sent().get('Body')).toMatch(/^Your TourenBuddy code: 654321/)
  })

  it('refuses a request whose signature does not verify, sending nothing', async () => {
    vi.mocked(Webhook).mockImplementationOnce(class {
      verify = vi.fn(() => {
        throw new Error('bad signature')
      })
    } as never)
    const res = await worker.fetch(smsRequest({ user: { phone: '41' }, sms: { otp: '1' } }), ENV as never)
    expect(res.status).toBe(401)
    expect(fetch).not.toHaveBeenCalled()
  })

  const authorization = () =>
    (fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].headers.Authorization
  const text = { user: { phone: '41790000001' }, sms: { otp: '123456' } }

  it('signs in with the account\'s Auth Token while no API key is set', async () => {
    await worker.fetch(smsRequest(text), ENV as never)
    expect(authorization()).toBe(`Basic ${btoa('AC123:token')}`)
  })

  it('signs in with the API key once both of its parts are set, the account still in the address', async () => {
    const env = { ...ENV, TWILIO_API_KEY_SID: 'SK123', TWILIO_API_KEY_SECRET: 'keysecret' }
    const res = await worker.fetch(smsRequest(text), env as never)
    expect(res.status).toBe(200)
    expect(authorization()).toBe(`Basic ${btoa('SK123:keysecret')}`)
    expect((fetch as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain('/Accounts/AC123/')
  })

  it('keeps the Auth Token while only half of an API key is set', async () => {
    await worker.fetch(smsRequest(text), { ...ENV, TWILIO_API_KEY_SID: 'SK123' } as never)
    expect(authorization()).toBe(`Basic ${btoa('AC123:token')}`)
  })

  it('sends with the API key alone once the Auth Token is taken out of the Worker', async () => {
    const env = { ...ENV, TWILIO_AUTH_TOKEN: undefined, TWILIO_API_KEY_SID: 'SK123', TWILIO_API_KEY_SECRET: 'keysecret' }
    const res = await worker.fetch(smsRequest(text), env as never)
    expect(res.status).toBe(200)
    expect(authorization()).toBe(`Basic ${btoa('SK123:keysecret')}`)
  })

  it('answers 500 with half an API key and no Auth Token, sending nothing', async () => {
    const env = { ...ENV, TWILIO_AUTH_TOKEN: undefined, TWILIO_API_KEY_SID: 'SK123' }
    const res = await worker.fetch(smsRequest(text), env as never)
    expect(res.status).toBe(500)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('answers 500 when Twilio is not configured', async () => {
    const res = await worker.fetch(smsRequest({}), { SEND_SMS_HOOK_SECRET: 'x' } as never)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: { http_code: 500, message: 'missing_configuration' } })
  })

  it('answers 400 without a number to text', async () => {
    const res = await worker.fetch(smsRequest({ user: {}, sms: { otp: '123456' } }), ENV as never)
    expect(res.status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('reports a failed delivery as 502 so Auth tells the user', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('nope', { status: 400 }))
    const res = await worker.fetch(
      smsRequest({ user: { phone: '41790000001' }, sms: { otp: '123456' } }),
      ENV as never,
    )
    expect(res.status).toBe(502)
  })
})
