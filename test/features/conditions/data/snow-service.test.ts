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
    _latitude: 46.197,
    _longitude: 8.055,
    _altitude: 1470,
    _hs: 29.6,
    ...over,
  });

  it('should take the listed stations’ readings, named from the list, in whole cm', async () => {
    respond({ status: 200, body: [reading({})] });

    expect(await fetchSnowStations()).toEqual([
      { id: known, name, lat: 46.197, lng: 8.055, elevation: 1470, cm: 30 },
    ]);
  });

  it('should leave out an unlisted station (an IMIS one, or a new one) and one without a reading', async () => {
    respond({
      status: 200,
      body: [reading({ _internalid: 'am-unknown' }), reading({ _hs: null }), reading({ _hs: -3 })],
    });

    expect(await fetchSnowStations()).toEqual([]);
  });

  it('should fail on an error status', async () => {
    respond({ status: 500 });
    await expect(fetchSnowStations()).rejects.toThrow('AlpineMeteo 500');
  });
});
