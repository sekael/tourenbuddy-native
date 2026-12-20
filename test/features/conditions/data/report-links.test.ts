import { REGION_OUTLINES } from '@/features/conditions/data/regions';
import {
  localityAt,
  meteoSwissLocalUrl,
  meteoSwissSlug,
} from '@/features/conditions/data/report-links';
import { areaOfRegion, regionAt } from '@/features/conditions/domain/conditions';

describe('meteoSwissSlug', () => {
  // Checked against meteoschweiz.admin.ch on 2026-12-17.
  it.each([
    ['Simplon Dorf', 'simplon-dorf'],
    ['Göschenen', 'goeschenen'],
    ['Zürich', 'zuerich'],
    ['St. Moritz', 'st-moritz'],
    ["Château-d'Oex", 'chateau-d-oex'],
    ['Evolène', 'evolene'],
    ['La Fouly VS', 'la-fouly-vs'],
    ['Sils/Segl Maria', 'sils-maria'],
    ['Biel/Bienne', 'biel-bienne'],
  ])('should name %s as MeteoSwiss does', (name, slug) => {
    expect(meteoSwissSlug(name)).toBe(slug);
  });

  it('should link the page in the app’s language', () => {
    const place = { plz: 3907, name: 'Simplon Dorf' };
    expect(meteoSwissLocalUrl(place, 'de-CH')).toBe(
      'https://www.meteoschweiz.admin.ch/lokalprognose/simplon-dorf/3907.html',
    );
    expect(meteoSwissLocalUrl(place, 'en')).toBe(
      'https://www.meteoswiss.admin.ch/local-forecasts/simplon-dorf/3907.html',
    );
  });
});

describe('localityAt', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  const respond = (body: unknown) => ({ ok: true, json: () => Promise.resolve(body) });

  it('should read the postal locality swisstopo finds at a point, at MeteoSwiss’s height', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      respond({
        results: [{ attributes: { plz: 3816, langtext: 'Burglauenen', zusziff: '01' } }],
      }),
    );
    // The additional digits pick the place within the postal code: Lütschental is 381600.
    await expect(localityAt({ lng: 7.976, lat: 46.636 })).resolves.toEqual({
      plz: 3816,
      name: 'Burglauenen',
      height: 900,
    });
    global.fetch = jest.fn().mockResolvedValue(
      respond({
        results: [{ attributes: { plz: 3907, langtext: 'Simplon Dorf', zusziff: '99' } }],
      }),
    );
    await expect(localityAt({ lng: 8.056, lat: 46.196 })).resolves.toMatchObject({ height: null });
  });

  it('should take the nearby locality forecast nearest the place’s height (round 17)', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      respond({
        results: [
          { attributes: { plz: 3658, langtext: 'Merligen', zusziff: '00' } },
          { attributes: { plz: 3803, langtext: 'Beatenberg', zusziff: '00' } },
          { attributes: { plz: 3907, langtext: 'Simplon Dorf', zusziff: '99' } },
        ],
      }),
    );
    // A take-off at 1963 m on the postal border above the lake.
    await expect(localityAt({ lng: 7.77, lat: 46.71 }, 1963)).resolves.toMatchObject({
      name: 'Beatenberg',
    });
    expect(String(jest.mocked(global.fetch).mock.calls[0]![0])).toContain('tolerance=50');
    // A start in the village by the lake keeps the lake's.
    await expect(localityAt({ lng: 7.7, lat: 46.7 }, 600)).resolves.toMatchObject({
      name: 'Merligen',
    });
  });

  it('should give none outside Switzerland, on an odd answer or offline', async () => {
    global.fetch = jest.fn().mockResolvedValue(respond({ results: [] }));
    await expect(localityAt({ lng: 11, lat: 48 })).resolves.toBeNull();
    global.fetch = jest.fn().mockResolvedValue(respond({ error: 'nope' }));
    await expect(localityAt({ lng: 8, lat: 46 })).resolves.toBeNull();
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(localityAt({ lng: 8, lat: 46 })).resolves.toBeNull();
  });
});

describe('REGION_OUTLINES', () => {
  // The bundled outlines (scripts/slf-regions.mjs) put known places in their SLF region and area.
  it.each([
    ['Simplon Dorf', { lng: 8.056, lat: 46.196 }, 'CH-4232', 'CH-423'],
    ['Wildstrubel', { lng: 7.53, lat: 46.4 }, 'CH-1225', 'CH-122'],
    ['Pizol', { lng: 9.39, lat: 46.96 }, 'CH-3224', 'CH-322'],
    ['Monte San Giorgio', { lng: 8.95, lat: 45.91 }, 'CH-6132', 'CH-613'],
  ])('should place %s', (_, point, region, area) => {
    expect(regionAt(point, REGION_OUTLINES)).toBe(region);
    expect(areaOfRegion(region)).toBe(area);
  });

  it('should place nothing outside Switzerland', () => {
    expect(regionAt({ lng: 11.4, lat: 47.27 }, REGION_OUTLINES)).toBeNull();
  });
});
