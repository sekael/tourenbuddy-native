import type { DayWeather, Forecast } from '@/features/conditions/domain/conditions';
import {
  anchorSnow,
  mapClassAt,
  snowSourceAt,
  stationFor,
  type SnowMap,
  type SnowStation,
} from '@/features/conditions/domain/snow';

// #88 follow-up (owner, 2026-12-21): snow on the ground from a station close by, else SLF's map,
// the model only carrying it to the next days.

/** A square around [lng, lat], `r` degrees each way. */
const square = (lng: number, lat: number, r: number): [number, number][] => [
  [lng - r, lat - r],
  [lng + r, lat - r],
  [lng + r, lat + r],
  [lng - r, lat + r],
  [lng - r, lat - r],
];

// Nested classes around Simplon Dorf (8.055, 46.197): 5 cm wide, 20 cm narrower, 50 cm narrower still.
const map: SnowMap = {
  day: '2026-12-21',
  bands: [
    { cm: 5, polygons: [[square(8.055, 46.197, 0.1)]] },
    { cm: 20, polygons: [[square(8.055, 46.197, 0.05)]] },
    // A 50 cm class with a hole where Simplon Dorf lies.
    { cm: 50, polygons: [[square(8.055, 46.197, 0.03), square(8.055, 46.197, 0.01)]] },
    { cm: 200, polygons: [[square(8.2, 46.3, 0.01)]] },
  ],
};

const station = (over: Partial<SnowStation>): SnowStation => ({
  id: '4SM0',
  provider: 'SLF',
  name: 'Simplon Dorf',
  lat: 46.197,
  lng: 8.055,
  elevation: 1470,
  cm: 30,
  ...over,
});

describe('stationFor', () => {
  const place = { lat: 46.1969, lng: 8.0551, elevation: 1477 };

  it('should take a station in the same village at about the same height', () => {
    expect(stationFor(place, [station({})])?.station.name).toBe('Simplon Dorf');
  });

  it('should leave out a station higher or lower than 200 m, however close', () => {
    expect(stationFor(place, [station({ elevation: 1700 })])).toBeNull();
    expect(stationFor(place, [station({ elevation: 1250 })])).toBeNull();
  });

  it('should leave out a station more than 3 km away, at the same height', () => {
    expect(stationFor(place, [station({ lat: 46.235 })])).toBeNull();
  });

  it('should prefer the station nearer in height over a slightly closer one far above', () => {
    const near = station({ id: 'a', name: 'Close, 190 m above', elevation: 1667 });
    const level = station({ id: 'b', name: 'Level, 1 km away', lat: 46.206, elevation: 1480 });
    expect(stationFor(place, [near, level])?.station.name).toBe('Level, 1 km away');
  });

  it('should take no station for a place without a height', () => {
    expect(stationFor({ ...place, elevation: null }, [station({})])).toBeNull();
  });
});

describe('mapClassAt', () => {
  it('should read the deepest class whose area holds the place', () => {
    expect(mapClassAt({ lng: 8.055, lat: 46.237 }, map)).toEqual({ low: 20, high: 50 });
  });

  it('should honour a hole in a class', () => {
    // Inside the 50 cm square, but in its hole: the 20 cm class.
    expect(mapClassAt({ lng: 8.055, lat: 46.197 }, map)).toEqual({ low: 20, high: 50 });
    expect(mapClassAt({ lng: 8.055, lat: 46.217 }, map)).toEqual({ low: 50, high: 200 });
  });

  it('should read outside every class as under the first, and the top class as open-ended', () => {
    expect(mapClassAt({ lng: 7.5, lat: 46.0 }, map)).toEqual({ low: 0, high: 5 });
    expect(mapClassAt({ lng: 8.2, lat: 46.3 }, map)).toEqual({ low: 200, high: null });
  });
});

describe('snowSourceAt', () => {
  const place = { lat: 46.1969, lng: 8.0551, elevation: 1477 };
  const snow = { stations: [station({})], stationsDay: '2026-12-21', map };

  it('should take a station close by before the map', () => {
    expect(snowSourceAt(place, snow, true)).toMatchObject({
      kind: 'station',
      cm: 30,
      provider: 'SLF',
    });
  });

  it('should take the map without a station close by, where it covers the place', () => {
    expect(snowSourceAt(place, { ...snow, stations: [] }, true)).toEqual({
      kind: 'map',
      day: '2026-12-21',
      low: 20,
      high: 50,
    });
  });

  it('should take no map outside its cover: no class there is no map, not no snow', () => {
    expect(snowSourceAt(place, { ...snow, stations: [] }, false)).toBeNull();
    expect(snowSourceAt(place, { stations: null, stationsDay: null, map: null }, true)).toBeNull();
  });
});

describe('anchorSnow', () => {
  const day = (d: string, snowDepth: number | null): DayWeather => ({
    day: d,
    code: 3,
    tempMax: 0,
    tempMin: -5,
    precipitation: 0,
    snowfall: 0,
    gusts: 20,
    snowDepth,
    freezingLevel: 1500,
  });
  // The model's Simplon Dorf: 97 cm today, 12 cm settling tomorrow, 20 cm new snow after.
  const model: Forecast = {
    days: [
      day('2026-12-20', 94),
      day('2026-12-21', 97),
      day('2026-12-22', 85),
      day('2026-12-23', 105),
    ],
  };
  const depths = (f: Forecast) => f.days.map((d) => d.snowDepth);
  const dorf = {
    kind: 'station',
    day: '2026-12-21',
    cm: 30,
    provider: 'SLF',
    name: 'Simplon Dorf',
    elevation: 1470,
    km: 0.1,
  } as const;

  it('should set today from the station and carry the model’s change: new snow adds, settling shrinks in proportion', () => {
    const anchored = anchorSnow(model, dorf);
    // The day before and after shrink to 94/97 and 85/97 of 30; then 30 + (105 − 97).
    expect(depths(anchored)).toEqual([29, 30, 26, 38]);
    expect(anchored.days.every((d) => d.snowFrom === dorf)).toBe(true);
  });

  it('should leave the model where it lies inside the map’s class', () => {
    const anchored = anchorSnow(model, { kind: 'map', day: '2026-12-21', low: 80, high: 120 });
    expect(depths(anchored)).toEqual([94, 97, 85, 105]);
  });

  it('should pull the model into the map’s class: just under its top, or up to its bottom', () => {
    expect(depths(anchorSnow(model, { kind: 'map', day: '2026-12-21', low: 5, high: 20 }))).toEqual(
      [18, 19, 17, 27],
    );
    expect(
      depths(anchorSnow(model, { kind: 'map', day: '2026-12-21', low: 200, high: null }))[1],
    ).toBe(200);
  });

  it('should read under the map’s first class as bare ground, the days after adding only new snow (round 6)', () => {
    // Ärnergale's start: the model's 26 cm in SLF's "under 5 cm".
    const valley: Forecast = {
      days: [day('2026-12-21', 26), day('2026-12-22', 21), day('2026-12-23', 33)],
    };
    expect(depths(anchorSnow(valley, { kind: 'map', day: '2026-12-21', low: 0, high: 5 }))).toEqual(
      [0, 0, 7],
    );
  });

  it('should give a model without snow the station’s, and add only new snow to it', () => {
    const bare: Forecast = { days: [day('2026-12-21', 0), day('2026-12-22', 6)] };
    expect(depths(anchorSnow(bare, { ...dorf, cm: 12 }))).toEqual([12, 18]);
  });

  it('should change nothing without a source, or without the model’s depth on the source’s day', () => {
    expect(anchorSnow(model, null)).toBe(model);
    const gap: Forecast = { days: [day('2026-12-21', null), day('2026-12-22', 50)] };
    expect(anchorSnow(gap, dorf)).toBe(gap);
    expect(anchorSnow(model, { ...dorf, day: '2026-12-25' })).toBe(model);
  });

  it('should never go below 0 cm', () => {
    const melting: Forecast = { days: [day('2026-12-21', 10), day('2026-12-22', 0)] };
    expect(depths(anchorSnow(melting, { ...dorf, cm: 0 }))).toEqual([0, 0]);
  });
});
