import { fetchBulletin, toBulletin } from '@/features/conditions/data/bulletin-service';

/** A feature as the SLF's GeoJSON has it, trimmed to what the app reads (and a little more). */
const feature = (properties: Record<string, unknown>) => ({
  type: 'Feature',
  geometry: { type: 'Polygon', coordinates: [] },
  properties: { lang: 'de', ...properties },
});

const rated = feature({
  regions: [{ regionID: 'CH-4232', name: 'Südliches Simplon Gebiet' }],
  validTime: { startTime: '2026-12-17T16:00:00Z', endTime: '2026-12-18T16:00:00Z' },
  publicationTime: '2026-12-17T16:00:00Z',
  nextUpdate: '2026-12-18T07:00:00Z',
  dangerRatings: [{ mainValue: 'considerable', customData: { CH: { subdivision: 'minus' } } }],
  avalancheProblems: [
    { problemType: 'wind_slab', customData: { CH: { coreZoneText: 'über 2200m' } } },
    { problemType: 'gliding_snow', customData: { CH: { coreZoneText: 'unter 2600m' } } },
    { problemType: 'persistent_weak_layers', customData: { CH: { coreZoneText: 'über 2200m' } } },
  ],
});

describe('toBulletin', () => {
  it('should read the day the ratings hold for, and when the next comes', () => {
    const bulletin = toBulletin({ features: [rated] });
    expect(bulletin).toMatchObject({
      day: '2026-12-18',
      published: '2026-12-17T16:00:00Z',
      nextUpdate: '2026-12-18T07:00:00Z',
    });
    expect(bulletin.regions['CH-4232']).toEqual({
      name: 'Südliches Simplon Gebiet',
      rating: {
        level: 3,
        subdivision: 'minus',
        problems: ['wind_slab', 'gliding_snow', 'persistent_weak_layers'],
        coreZones: ['über 2200m', 'unter 2600m'],
      },
    });
  });

  it('should keep a region SLF leaves unrated, without a rating', () => {
    const unrated = feature({
      regions: [{ regionID: 'CH-8214', name: 'Moutier - Tavannes' }],
      fill: null,
    });
    expect(toBulletin({ features: [rated, unrated] }).regions['CH-8214']).toEqual({
      name: 'Moutier - Tavannes',
      rating: null,
    });
  });

  it('should not guess a level it does not know', () => {
    const odd = feature({
      regions: [{ regionID: 'CH-1', name: 'X' }],
      validTime: { endTime: '2026-12-18T16:00:00Z' },
      dangerRatings: [{ mainValue: 'no_snow' }],
    });
    expect(toBulletin({ features: [odd] }).regions['CH-1']!.rating).toBeNull();
  });

  it('should hold no ratings when nothing is in force (summer)', () => {
    const summer = toBulletin({
      features: [feature({ regions: [{ regionID: 'CH-1', name: 'X' }] })],
    });
    expect(summer).toMatchObject({ day: '1970-01-01', regions: {} });
  });

  it('should refuse a shape it does not know', () => {
    expect(() => toBulletin({ bulletins: [] })).toThrow();
    expect(() => toBulletin({ features: [feature({ regions: 'CH-1' })] })).toThrow();
  });
});

describe('fetchBulletin', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('should ask for the bulletin in the app’s language and fail on an error status', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: false, status: 503 });
    global.fetch = fetchMock;
    await expect(fetchBulletin('en')).rejects.toThrow('SLF 503');
    expect(fetchMock.mock.calls[0][0]).toBe('https://aws.slf.ch/api/bulletin/caaml/en/geojson');
  });
});
