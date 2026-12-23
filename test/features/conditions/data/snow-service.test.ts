import { env } from '@/core/env';
import { fetchSnowMap, fetchSnowStations } from '@/features/conditions/data/snow-service';
import names from '@/features/conditions/data/snow-stations.json';

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});

const respond = (...answers: { status: number; body?: unknown }[]) => {
  const fetchMock = jest.fn();
  for (const { status, body } of answers)
    fetchMock.mockResolvedValueOnce({ ok: status < 400, status, json: async () => body });
  global.fetch = fetchMock;
  return fetchMock;
};

const ring: [number, number][] = [
  [8, 46],
  [8.1, 46],
  [8.1, 46.1],
  [8, 46],
];
const feature = (value: number) => ({
  type: 'Feature',
  properties: { value, fill: '#000', zIndex: 1 },
  geometry: { type: 'MultiPolygon', coordinates: [[ring]] },
});

describe('fetchSnowMap', () => {
  it('should read today’s map, its classes from the shallowest up', async () => {
    const fetchMock = respond({ status: 200, body: { features: [feature(50), feature(5)] } });

    const map = await fetchSnowMap('2026-12-21');

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://snow-maps-hs.slf.ch/public/hs/map/HS1D/2026-12-21/geojson',
    );
    expect(map?.day).toBe('2026-12-21');
    expect(map?.bands.map((b) => b.cm)).toEqual([5, 50]);
    expect(map?.bands[0]!.polygons).toEqual([[ring]]);
  });

  it('should take the day before’s while today’s isn’t out yet (before about 07:00)', async () => {
    const fetchMock = respond({ status: 404 }, { status: 200, body: { features: [feature(5)] } });

    expect((await fetchSnowMap('2026-12-21'))?.day).toBe('2026-12-20');
    expect(fetchMock.mock.calls[1][0]).toContain('/HS1D/2026-12-20/geojson');
  });

  it('should have no map out of season, and fail on an error or an odd answer', async () => {
    respond({ status: 404 }, { status: 404 });
    expect(await fetchSnowMap('2026-08-01')).toBeNull();

    respond({ status: 503 });
    await expect(fetchSnowMap('2026-12-21')).rejects.toThrow('SLF snow map 503');

    respond({
      status: 200,
      body: { features: [{ properties: { value: 5 }, geometry: { type: 'Point' } }] },
    });
    await expect(fetchSnowMap('2026-12-21')).rejects.toThrow();
  });
});

describe('fetchSnowStations', () => {
  const [known, name] = Object.entries(names as Record<string, string>)[0]!;
  const reading = (over: object) => ({
    result: '_result',
    _internalid: known,
    _latitude: 47.21,
    _longitude: 11.02,
    _altitude: 2020,
    _hs: 29.6,
    ...over,
  });
  const dorf = { code: '4SM0', label: 'Simplon Dorf ', lon: 8.056, lat: 46.197, elevation: 1470 };
  const murren = { code: '1MR0', label: 'Mürren', lon: 7.89, lat: 46.558, elevation: 1650 };
  type Answer = { status: number; body?: unknown };
  /** Answers by the URL's end: SLF's two files through the Worker, AlpineMeteo's readings. */
  const serve = (answers: { stations?: Answer; measurements?: Answer; alpineMeteo?: Answer }) => {
    const fetchMock = jest.fn(async (url: string) => {
      const answer = url.endsWith('/snow/study-plot/stations')
        ? answers.stations
        : url.endsWith('/snow/study-plot/measurements')
          ? answers.measurements
          : url === 'https://alpinemeteo.com/data/hs.json'
            ? answers.alpineMeteo
            : undefined;
      if (!answer) throw new Error(`unexpected ${url}`);
      return { ok: answer.status < 400, status: answer.status, json: async () => answer.body };
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    return fetchMock;
  };
  const slf = {
    stations: { status: 200, body: [dorf, murren] },
    measurements: {
      status: 200,
      body: [{ station_code: '4SM0', measure_date: '2026-12-22T06:00:00Z', HS: 29.6 }],
    },
  };
  const slfDorf = {
    id: '4SM0',
    provider: 'SLF',
    name: 'Simplon Dorf',
    lat: 46.197,
    lng: 8.056,
    elevation: 1470,
    cm: 30,
  };
  const abroad = {
    id: known,
    provider: 'AlpineMeteo',
    name,
    lat: 47.21,
    lng: 11.02,
    elevation: 2020,
    cm: 30,
  };
  beforeEach(() => {
    env.EXPO_PUBLIC_NOTIFY_HOOK_URL = 'https://worker.example';
  });

  it('should take SLF’s stations read today through the Worker, and AlpineMeteo’s abroad', async () => {
    const fetchMock = serve({ ...slf, alpineMeteo: { status: 200, body: [reading({})] } });

    // Mürren didn't report today: not in SLF's readings, so it doesn't count.
    expect(await fetchSnowStations()).toEqual([slfDorf, abroad]);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(
      expect.arrayContaining([
        'https://worker.example/snow/study-plot/stations',
        'https://worker.example/snow/study-plot/measurements',
      ]),
    );
  });

  it('should leave out an unlisted AlpineMeteo station (a Swiss one, or a new one) and readings without a depth', async () => {
    serve({
      stations: { status: 200, body: [dorf, murren] },
      measurements: {
        status: 200,
        body: [
          { station_code: '4SM0', HS: null },
          { station_code: '1MR0', HS: -1 },
        ],
      },
      alpineMeteo: {
        status: 200,
        body: [
          reading({ _internalid: 'am-unknown' }),
          reading({ _hs: null }),
          reading({ _hs: -3 }),
        ],
      },
    });

    expect(await fetchSnowStations()).toEqual([]);
  });

  it('should keep either network when the other fails, and fail only when both do', async () => {
    serve({ ...slf, alpineMeteo: { status: 429 } });
    expect(await fetchSnowStations()).toEqual([slfDorf]);

    serve({
      ...slf,
      measurements: { status: 502 },
      alpineMeteo: { status: 200, body: [reading({})] },
    });
    expect(await fetchSnowStations()).toEqual([abroad]);

    serve({
      ...slf,
      stations: { status: 200, body: [{ code: '4SM0' }] },
      alpineMeteo: { status: 500 },
    });
    await expect(fetchSnowStations()).rejects.toThrow('AlpineMeteo 500');
  });

  it('should read SLF’s stations only through the Worker: without it, AlpineMeteo’s alone', async () => {
    env.EXPO_PUBLIC_NOTIFY_HOOK_URL = undefined;
    const fetchMock = serve({ alpineMeteo: { status: 200, body: [reading({})] } });

    expect(await fetchSnowStations()).toEqual([abroad]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
