import { JSON_HEADERS, jsonResponse } from './config'

/**
 * SLF's manual snow stations (study plots) for the app's snow depth (#88 follow-up): the station
 * list and today's readings, passed through unchanged. SLF's Measurement API sends no CORS headers
 * (the web app can't call it) and, by its terms, isn't sized to serve every device directly
 * (https://www.slf.ch/en/services-and-products/slf-data-service). Data: WSL Institute for Snow and
 * Avalanche Research SLF, CC BY 4.0; the app names SLF under each value.
 */
const SLF = 'https://measurement-api.slf.ch/public/api/study-plot/'
const PATHS = new Set(['stations', 'measurements'])
const FRESH_MS = 15 * 60 * 1000

// ponytail: per-isolate memory plus Cloudflare's fetch cache; a cold isolate asks SLF again. KV if
// requests grow.
const kept = new Map<string, { at: number, body: string }>()

export async function handleSnowStudyPlots(path: string): Promise<Response> {
  if (!PATHS.has(path))
    return jsonResponse(404, { error: 'not_found' })
  let hit = kept.get(path)
  if (!hit || Date.now() - hit.at > FRESH_MS) {
    try {
      const upstream = await fetch(SLF + path, { cf: { cacheTtl: FRESH_MS / 1000, cacheEverything: true } })
      if (!upstream.ok)
        return jsonResponse(502, { error: 'slf_unavailable', status: upstream.status })
      hit = { at: Date.now(), body: await upstream.text() }
      kept.set(path, hit)
    }
    catch (err) {
      console.error(`[snow] SLF ${path} failed: ${(err as Error).message}`)
      return jsonResponse(502, { error: 'slf_unavailable' })
    }
  }
  return new Response(hit.body, {
    status: 200,
    headers: { ...JSON_HEADERS, 'Cache-Control': `public, max-age=${FRESH_MS / 1000}` },
  })
}

/** For tests: forget what was kept. */
export function forgetSnowStudyPlots() {
  kept.clear()
}
