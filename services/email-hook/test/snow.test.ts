import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker from '../src/index'
import { forgetSnowStudyPlots } from '../src/snow'

const env = {} as never
const get = (path: string, headers: Record<string, string> = {}) =>
  worker.fetch(new Request(`https://worker.example.com${path}`, { headers }), env)

describe('snow/study-plot', () => {
  beforeEach(() => {
    forgetSnowStudyPlots()
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('[{"code":"1MR0"}]', { status: 200 }))
  })
  afterEach(() => vi.useRealTimers())

  it('should pass SLF\'s answer through, CORS for the web app', async () => {
    const res = await get('/snow/study-plot/stations', { Origin: 'https://tourenbuddy.ch' })

    expect(res.status).toBe(200)
    expect(await res.text()).toBe('[{"code":"1MR0"}]')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://tourenbuddy.ch')
    expect(vi.mocked(fetch).mock.calls[0]![0]).toBe('https://measurement-api.slf.ch/public/api/study-plot/stations')
  })

  it('should ask SLF once per path in 15 minutes, then again', async () => {
    vi.useFakeTimers()
    await get('/snow/study-plot/measurements')
    await get('/snow/study-plot/measurements')
    expect(fetch).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(15 * 60 * 1000 + 1)
    await get('/snow/study-plot/measurements')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('should proxy nothing but the two paths', async () => {
    expect((await get('/snow/study-plot/../imis/stations')).status).not.toBe(200)
    expect((await get('/snow/study-plot/station/1MR0/measurements')).status).toBe(404)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('should answer 502 when SLF fails or can\'t be reached, and keep nothing', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response('down', { status: 503 }))
    expect((await get('/snow/study-plot/stations')).status).toBe(502)

    vi.mocked(fetch).mockRejectedValueOnce(new Error('timeout'))
    expect((await get('/snow/study-plot/stations')).status).toBe(502)

    expect((await get('/snow/study-plot/stations')).status).toBe(200)
    expect(fetch).toHaveBeenCalledTimes(3)
  })
})
