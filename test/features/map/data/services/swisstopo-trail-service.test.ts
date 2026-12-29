import { stubGlobal, unstubAllGlobals } from '../../../../support/globals';
import {
  fetchSkiRoute,
  mapSkiRoute,
  SkiRouteNotFoundError,
} from '@/features/map/data/services/swisstopo-trail-service';

const NO_INFO = {
  target_name: null,
  name: 'Keine Routeninfo verfügbar',
  name_en: 'No route information available',
};

function feature(geometry: unknown, properties: Record<string, unknown> = NO_INFO) {
  return { id: '{abc}', geometry, properties } as Parameters<typeof mapSkiRoute>[0];
}

const params = {
  url: 'https://data.test/ski-routes/v1/routes/1.json',
  locale: 'de-CH',
  signal: new AbortController().signal,
};

describe('mapSkiRoute', () => {
  it('should keep every part of a MultiLineString as its own line, dropping altitude', () => {
    const trail = mapSkiRoute(
      feature({
        type: 'MultiLineString',
        coordinates: [
          [
            [8, 46, 1200],
            [8.1, 46.1],
          ],
          [
            [9, 47],
            [9.1, 47.1],
          ],
        ],
      }),
      'en',
    );
    expect(trail.lines).toEqual([
      [
        [8, 46],
        [8.1, 46.1],
      ],
      [
        [9, 47],
        [9.1, 47.1],
      ],
    ]);
  });

  it('should map a route without target to route: null', () => {
    expect(
      mapSkiRoute(
        feature({
          type: 'LineString',
          coordinates: [
            [8, 46],
            [8.1, 46.1],
          ],
        }),
        'en',
      ).route,
    ).toBeNull();
  });

  it('should fall back to the original text when the UI language is missing', () => {
    const trail = mapSkiRoute(
      feature(
        {
          type: 'LineString',
          coordinates: [
            [8, 46],
            [8.1, 46.1],
          ],
        },
        {
          target_name: 'Alpelenhörnli',
          target_altitude: 2024,
          name: 'Vom Skigebiet Engelberg',
          name_de: 'Vom Skigebiet Engelberg',
          name_en: null,
          difficulty_de: 'WS+',
          ascent_altitude: '780',
          url_sac_de: 'https://sac/de',
        },
      ),
      'en',
    );
    expect(trail.route).toMatchObject({
      name: 'Vom Skigebiet Engelberg',
      difficulty: 'WS+',
      ascentM: 780,
      descentM: null,
      sacUrl: 'https://sac/de',
    });
  });

  it('should drop a route link that is not a web address', () => {
    const line = {
      type: 'LineString' as const,
      coordinates: [
        [8, 46],
        [8.1, 46.1],
      ],
    };
    const linked = (url: string) =>
      mapSkiRoute(feature(line, { target_name: 'Piz', url_sac_de: url }), 'de').route?.sacUrl;
    expect(linked('javascript:alert(1)')).toBeNull();
    expect(linked('http://sac.example/route')).toBeNull();
    expect(linked('https://www.sac-cas.ch/route')).toBe('https://www.sac-cas.ch/route');
  });
});

describe('fetchSkiRoute', () => {
  afterEach(() => unstubAllGlobals());

  it('should reject a route file that fails validation', async () => {
    stubGlobal(
      'fetch',
      jest.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            id: 1,
            geometry: { type: 'Point', coordinates: [8, 46] },
            properties: {},
          }),
        ),
      ),
    );
    await expect(fetchSkiRoute(params)).rejects.toThrow();
  });

  it('should reject a non-OK response', async () => {
    stubGlobal('fetch', jest.fn().mockResolvedValue(new Response('', { status: 500 })));
    await expect(fetchSkiRoute(params)).rejects.toThrow('500');
  });

  it('should reject a missing route file as not found, distinct from other failures', async () => {
    stubGlobal('fetch', jest.fn().mockResolvedValue(new Response('', { status: 404 })));
    await expect(fetchSkiRoute(params)).rejects.toBeInstanceOf(SkiRouteNotFoundError);
  });

  it('should reject when the caller aborts', async () => {
    stubGlobal(
      'fetch',
      jest.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) =>
            init.signal!.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            ),
          ),
      ),
    );
    const controller = new AbortController();
    const pending = fetchSkiRoute({ ...params, signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toThrow('Aborted');
  });
});
