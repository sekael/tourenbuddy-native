import {
  addDays,
  recommendedOnDay,
  statusDay,
  assessDay,
  forecastPlaces,
  leadingFactor,
  regionAt,
  tourConditions,
  type AvalancheRating,
  type Bulletin,
  type DayInput,
  type DayWeather,
  type Factor,
  type Forecast,
  type RegionOutlines,
} from '@/features/conditions/domain/conditions';
import type { Tour } from '@/features/tours/domain/entities/tour';
import { TOUR_FILL } from '../../../fixtures/tour-fill';

const TODAY = '2026-12-17';
const REGION = 'CH-4232';

function tour(overrides: Partial<Tour> = {}): Tour {
  return {
    ...TOUR_FILL,
    id: 't',
    userId: 'me',
    plannedDate: null,
    goal: { lng: 8.07, lat: 46.23 },
    name: 'Tour',
    partnerIds: [],
    tourTypes: ['skitour'],
    elevation: 3000,
    gpxFilepath: null,
    description: null,
    seasons: null,
    startPoint: null,
    endPoint: null,
    equipment: null,
    notes: null,
    completed: false,
    ...overrides,
  };
}

/** A calm, sunny winter day with a good base: every factor good. */
function day(overrides: Partial<DayWeather> = {}): DayWeather {
  return {
    day: TODAY,
    code: 0,
    tempMax: -3,
    tempMin: -9,
    precipitation: 0,
    snowfall: 0,
    gusts: 20,
    snowDepth: 120,
    freezingLevel: 1800,
    ...overrides,
  };
}

const input = (goal: Partial<DayWeather> = {}, more: Partial<DayInput> = {}): DayInput => ({
  goal: day(goal),
  before: [],
  ...more,
});

/** Yesterday, then the 7 forecast days from today. */
const week = (make: (i: number) => Partial<DayWeather> = () => ({})): Forecast => ({
  days: Array.from({ length: 8 }, (_, i) => day({ day: addDays(TODAY, i - 1), ...make(i - 1) })),
});

const rating = (level: 1 | 2 | 3 | 4 | 5): AvalancheRating => ({
  level,
  subdivision: 'plus',
  problems: ['wind_slab'],
  coreZones: ['above 2000m'],
});

const bulletin = (level: 1 | 2 | 3 | 4 | 5 | null, bulletinDay = TODAY): Bulletin => ({
  day: bulletinDay,
  published: '2026-12-16T16:00:00Z',
  nextUpdate: '2026-12-17T07:00:00Z',
  regions: { [REGION]: { name: 'Südliches Simplon Gebiet', rating: level ? rating(level) : null } },
});

const kinds = (factors: Factor[]) => factors.map((f) => f.kind);
const factor = <K extends Factor['kind']>(factors: Factor[], kind: K) =>
  factors.find((f) => f.kind === kind) as Extract<Factor, { kind: K }> | undefined;
const snow = (factors: Factor[]) =>
  factors
    .filter((f): f is Extract<Factor, { kind: 'snowCover' }> => f.kind === 'snowCover')
    .map((f) => [f.at, f.cm, f.severity]);

describe('assessDay', () => {
  it('should call a thunderstorm day poor whatever else looks fine', () => {
    const hike = tour({ tourTypes: ['hiking'] });
    expect(assessDay(hike, input({ code: 95, snowDepth: 0 }), null, null).verdict).toBe('poor');
  });

  it('should judge snow differently for a ski tour and a hike at the same place', () => {
    const ski = tour();
    const hike = tour({ tourTypes: ['hiking'] });
    const avalanche = bulletin(1);
    expect(assessDay(ski, input({ snowDepth: 5 }), avalanche, REGION).verdict).toBe('poor');
    expect(assessDay(ski, input({ snowDepth: 80 }), avalanche, REGION).verdict).toBe('good');
    expect(assessDay(hike, input({ snowDepth: 5 }), avalanche, REGION).verdict).toBe('mixed');
    expect(assessDay(hike, input({ snowDepth: 80 }), avalanche, REGION).verdict).toBe('poor');
  });

  it('should hold paragliding to far lighter gusts than walking', () => {
    const gusty = input({ gusts: 35, snowDepth: 0 });
    expect(assessDay(tour({ tourTypes: ['paragliding'] }), gusty, null, null).verdict).toBe('poor');
    expect(assessDay(tour({ tourTypes: ['hiking'] }), gusty, null, null).verdict).toBe('good');
  });

  it('should ground a flight in any rain or snowfall (round 17, F-G14-precip-too-lenient)', () => {
    const flight = tour({ tourTypes: ['paragliding'] });
    const day = (precipitation: number) =>
      assessDay(flight, input({ precipitation, gusts: 5, snowDepth: 0 }), null, null).verdict;
    expect([day(0.2), day(0.5), day(2), day(3.2)]).toEqual(['good', 'mixed', 'poor', 'poor']);
  });

  it.each([
    [1, 'good'],
    [2, 'good'],
    [3, 'mixed'],
    [4, 'poor'],
    [5, 'poor'],
  ] as const)('should rate avalanche danger %i as %s for a ski tour', (level, verdict) => {
    expect(assessDay(tour(), input(), bulletin(level), REGION).verdict).toBe(verdict);
  });

  it('should leave the bulletin out of a hike with no snow, even in a rated region', () => {
    const low = tour({ tourTypes: ['hiking'], elevation: 1097 });
    const result = assessDay(low, input({ snowDepth: 0 }), bulletin(3), REGION);
    expect(kinds(result.factors)).not.toContain('avalanche');
    expect(result.verdict).toBe('good');
  });

  it('should bring the bulletin in for a hike once deep snow lies', () => {
    const result = assessDay(
      tour({ tourTypes: ['hiking'] }),
      input({ snowDepth: 40 }),
      bulletin(3),
      REGION,
    );
    expect(factor(result.factors, 'avalanche')?.rating.level).toBe(3);
  });

  it('should judge every sport on the snowpack by the bulletin, only flying not (owner, O-20)', () => {
    for (const type of ['skiing', 'snowboarding', 'mountain-biking', 'hiking'] as const) {
      const deep = assessDay(tour({ tourTypes: [type] }), input(), bulletin(4), REGION);
      expect(factor(deep.factors, 'avalanche')?.severity).toBe('bad');
      const thin = input({ snowDepth: 29 });
      const bare = assessDay(tour({ tourTypes: [type] }), thin, bulletin(4), REGION);
      expect(kinds(bare.factors)).not.toContain('avalanche');
    }
    const flight = assessDay(tour({ tourTypes: ['paragliding'] }), input(), bulletin(4), REGION);
    expect(kinds(flight.factors)).not.toContain('avalanche');
    // Walking up to fly is on the snowpack.
    const hikeAndFly = tour({ tourTypes: ['hiking', 'paragliding'] });
    expect(kinds(assessDay(hikeAndFly, input(), bulletin(4), REGION).factors)).toContain(
      'avalanche',
    );
  });

  it('should warn when the bulletin could not be loaded for avalanche terrain', () => {
    const result = assessDay(tour(), input(), null, REGION);
    expect(factor(result.factors, 'avalancheUnavailable')?.severity).toBe('caution');
    expect(result.verdict).toBe('mixed');
  });

  it('should carry the newest bulletin over to the days it doesn’t cover yet (owner, 2026-12-17)', () => {
    const result = assessDay(tour(), input({ day: addDays(TODAY, 2) }), bulletin(4), REGION);
    expect(factor(result.factors, 'avalanche')).toMatchObject({ from: TODAY, severity: 'bad' });
    expect(result.verdict).toBe('poor');
    const covered = assessDay(tour(), input(), bulletin(4), REGION);
    expect(factor(covered.factors, 'avalanche')?.from).toBeNull();
  });

  it('should tell a region without a rating from a place outside every region', () => {
    const unrated = assessDay(tour(), input(), bulletin(null), REGION);
    expect(factor(unrated.factors, 'avalancheNone')?.region).toBe('Südliches Simplon Gebiet');
    const outside = assessDay(tour(), input(), bulletin(3), null);
    expect(factor(outside.factors, 'avalancheNone')?.region).toBeNull();
  });

  it('should call a day outside the tour’s saved seasons poor', () => {
    const summer = tour({ tourTypes: ['hiking'], seasons: ['summer'] });
    const result = assessDay(summer, input({ snowDepth: 0 }), null, null);
    expect(factor(result.factors, 'season')?.seasons).toEqual(['summer']);
    expect(result.verdict).toBe('poor');
  });

  it('should lead with the first of the worst factors', () => {
    const hike = tour({ tourTypes: ['hiking'] });
    const result = assessDay(
      hike,
      input({ gusts: 80, precipitation: 15, snowDepth: 0 }),
      null,
      null,
    );
    expect(leadingFactor(result).kind).toBe('precipitation');
  });

  describe('a ski tour’s snow at its start and end (owner, 2026-12-17)', () => {
    const start = { lng: 8.056, lat: 46.196 };
    const end = { lng: 8.03, lat: 46.25 };
    const traverse = tour({
      startPoint: start,
      startPointElevation: 1472,
      endPoint: end,
      endPointElevation: 2005,
    });

    it('should judge snow at start, goal and end, the lowest deciding (owner, O-8)', () => {
      const result = assessDay(
        traverse,
        input({ snowDepth: 150 }, { start: day({ snowDepth: 4 }), end: day({ snowDepth: 60 }) }),
        bulletin(1),
        REGION,
      );
      expect(snow(result.factors)).toEqual([
        ['start', 4, 'bad'],
        ['goal', 150, 'good'],
        ['end', 60, 'good'],
      ]);
      expect(result.verdict).toBe('poor');
      // A wind-blown summit counts too.
      const bare = assessDay(
        traverse,
        input({ snowDepth: 20 }, { start: day({ snowDepth: 80 }), end: day({ snowDepth: 60 }) }),
        bulletin(1),
        REGION,
      );
      expect(factor(bare.factors, 'snowCover')).toMatchObject({ at: 'start', severity: 'good' });
      expect(snow(bare.factors)[1]).toEqual(['goal', 20, 'caution']);
    });

    it('should judge a round trip once, where it starts and ends', () => {
      const loop = tour({ startPoint: start, endPoint: { ...start } });
      expect(forecastPlaces(loop).map((p) => p.role)).toEqual(['goal', 'start']);
      const result = assessDay(
        loop,
        input({}, { start: day({ snowDepth: 25 }) }),
        bulletin(1),
        REGION,
      );
      expect(snow(result.factors)).toEqual([
        ['start', 25, 'caution'],
        ['goal', 120, 'good'],
      ]);
      // Its start's line names the end as well (F-G5-end-place-missing); a traverse's doesn't.
      expect(factor(result.factors, 'snowCover')).toMatchObject({ at: 'start', alsoEnd: true });
      const across = assessDay(
        traverse,
        input({}, { start: day({ snowDepth: 25 }), end: day({ snowDepth: 60 }) }),
        bulletin(1),
        REGION,
      );
      expect(factor(across.factors, 'snowCover')).not.toHaveProperty('alsoEnd');
    });

    it('should not ask for an end that is the goal', () => {
      const down = tour({ startPoint: start, endPoint: { lng: 8.07, lat: 46.23 } });
      expect(forecastPlaces(down).map((p) => p.role)).toEqual(['goal', 'start']);
    });

    it('should end a one-way tour at its goal', () => {
      const oneWay = tour({ startPoint: start });
      const result = assessDay(
        oneWay,
        input({ snowDepth: 90 }, { start: day({ snowDepth: 40 }) }),
        bulletin(1),
        REGION,
      );
      expect(snow(result.factors)).toEqual([
        ['start', 40, 'good'],
        ['goal', 90, 'good'],
      ]);
    });

    it('should judge thaw at the warmest snow place', () => {
      const result = assessDay(
        traverse,
        input({ tempMax: -2 }, { start: day({ tempMax: 7 }), end: day({ tempMax: 1 }) }),
        bulletin(1),
        REGION,
      );
      expect(factor(result.factors, 'thaw')).toMatchObject({ at: 'start', tempMax: 7 });
    });

    it('should ask for a hike’s start (heat) but never its end', () => {
      const hike = tour({ tourTypes: ['hiking'], startPoint: start, endPoint: end });
      expect(forecastPlaces(hike).map((p) => p.role)).toEqual(['goal', 'start']);
    });
  });

  describe('a flight’s or a ride’s weather at each of its places (owner, 2026-12-19, O-19)', () => {
    const start = { lng: 7.86, lat: 46.68 };
    const flight = tour({
      tourTypes: ['paragliding'],
      elevation: 1950,
      startPoint: start,
      endPoint: { lng: 7.85, lat: 46.69 },
      endPointElevation: 570,
    });
    const loop = tour({
      tourTypes: ['mountain-biking'],
      startPoint: start,
      endPoint: { ...start },
    });

    it('should ask for a flight’s end, and a round trip’s start only', () => {
      expect(forecastPlaces(flight).map((p) => p.role)).toEqual(['goal', 'start', 'end']);
      expect(forecastPlaces(loop).map((p) => p.role)).toEqual(['goal', 'start']);
    });

    const winds = (factors: Factor[]) =>
      factors
        .filter((f): f is Extract<Factor, { kind: 'wind' }> => f.kind === 'wind')
        .map((f) => [f.at, f.gusts, f.severity]);

    it('should call a calm take-off poor for gusts at the landing, each place named', () => {
      const result = assessDay(
        flight,
        input({ gusts: 10 }, { start: day({ gusts: 12 }), end: day({ gusts: 30 }) }),
        null,
        null,
      );
      expect(result.verdict).toBe('poor');
      expect(winds(result.factors)).toEqual([
        ['start', 12, 'good'],
        ['goal', 10, 'good'],
        ['end', 30, 'bad'],
      ]);
      expect(result.factors.find((f) => f.kind === 'wind' && f.at === 'end')).toMatchObject({
        elevation: 570,
      });
    });

    it('should show a calm landing too, and the goal’s sky where no place is worse (round 11)', () => {
      const result = assessDay(
        flight,
        input({ gusts: 10 }, { end: day({ gusts: 5, code: 3 }) }),
        null,
        null,
      );
      // The landing is milder, and still shown: it was looked at (F-G14-landing-weather-hidden).
      expect(winds(result.factors)).toEqual([
        ['goal', 10, 'good'],
        ['end', 5, 'good'],
      ]);
      // Overcast at the landing says no more than sun at take-off: the goal's sky.
      expect(factor(result.factors, 'sky')).toMatchObject({ code: 0, at: 'goal' });
    });

    it('should judge a ride’s storm and rain at its start, where a round trip ends', () => {
      const result = assessDay(
        loop,
        input(
          { snowDepth: 0, tempMax: 15, tempMin: 5 },
          { start: day({ code: 95, precipitation: 12, snowDepth: 0, tempMax: 26 }) },
        ),
        null,
        null,
      );
      expect(factor(result.factors, 'sky')).toMatchObject({ code: 95, at: 'start' });
      expect(
        result.factors
          .filter((f) => f.kind === 'precipitation')
          .map((f) => [f.kind === 'precipitation' && f.at, f.severity]),
      ).toEqual([
        ['start', 'bad'],
        ['goal', 'good'],
      ]);
      expect(factor(result.factors, 'heat')).toMatchObject({ tempMax: 26, at: 'start' });
      // A ride's gusts in riding words.
      expect(factor(result.factors, 'wind')?.for).toBe('riding');
    });

    it('should judge a hike’s weather at its goal only', () => {
      const hike = tour({ tourTypes: ['hiking'], startPoint: start });
      const stormyStart = input({ snowDepth: 0 }, { start: day({ code: 95, snowDepth: 0 }) });
      expect(assessDay(hike, stormyStart, null, null).verdict).toBe('good');
    });
  });

  it('should treat new snow on rock as a no-go for climbing, and as a caution on a trail', () => {
    const fresh = input({ snowfall: 1, snowDepth: 0 }, { before: [day({ snowfall: 2 })] });
    expect(
      factor(assessDay(tour({ tourTypes: ['climbing'] }), fresh, null, null).factors, 'newSnow'),
    ).toMatchObject({
      severity: 'bad',
      cm: 3,
    });
    expect(
      factor(assessDay(tour({ tourTypes: ['trailrunning'] }), fresh, null, null).factors, 'newSnow')
        ?.severity,
    ).toBe('caution');
  });

  it('should warn a bike tour of yesterday’s rain, and not a hike', () => {
    const wet = input({ snowDepth: 0 }, { before: [day({ precipitation: 18 })] });
    expect(
      kinds(assessDay(tour({ tourTypes: ['mountain-biking'] }), wet, null, null).factors),
    ).toContain('wetBefore');
    expect(
      kinds(assessDay(tour({ tourTypes: ['hiking'] }), wet, null, null).factors),
    ).not.toContain('wetBefore');
  });

  it('should name yesterday’s new snow for skis without calling the day worse', () => {
    const powder = input({}, { before: [day({ snowfall: 25 })] });
    const result = assessDay(tour(), powder, bulletin(1), REGION);
    expect(factor(result.factors, 'freshSnow')?.cm).toBe(25);
    expect(result.verdict).toBe('good');
  });

  it('should call 31 °C on foot poor', () => {
    const hot = input({ tempMax: 31, snowDepth: 0 });
    expect(
      factor(assessDay(tour({ tourTypes: ['hiking'] }), hot, null, null).factors, 'heat')?.severity,
    ).toBe('bad');
  });
});

describe('assessDay, after the expert panel (round 1)', () => {
  it('should treat fog at the take-off as a no-go for flying, and not for walking', () => {
    const fog = input({ code: 45, snowDepth: 0 });
    expect(assessDay(tour({ tourTypes: ['paragliding'] }), fog, null, null).verdict).toBe('poor');
    expect(assessDay(tour({ tourTypes: ['hiking'] }), fog, null, null).verdict).toBe('good');
  });

  it('should hold flying to 15 / 25 km/h gusts, ridges and skis to 40 / 60, walking to 50 / 70', () => {
    const gust = (gusts: number, tourTypes: Tour['tourTypes']) =>
      assessDay(tour({ tourTypes }), input({ gusts, snowDepth: 0 }), bulletin(1), REGION).verdict;
    expect([gust(15, ['paragliding']), gust(25, ['paragliding'])]).toEqual(['mixed', 'poor']);
    expect([gust(40, ['trailrunning']), gust(60, ['climbing'])]).toEqual(['mixed', 'poor']);
    expect([gust(45, ['hiking']), gust(50, ['hiking'])]).toEqual(['good', 'mixed']);
    expect(
      factor(assessDay(tour(), input({ gusts: 60 }), bulletin(1), REGION).factors, 'wind')
        ?.severity,
    ).toBe('bad');
  });

  it('should judge snow on the ground per activity: bikes from 3 / 10 cm, running bad from 10 cm', () => {
    const on = (cm: number, tourTypes: Tour['tourTypes']) =>
      factor(
        assessDay(tour({ tourTypes }), input({ snowDepth: cm }), null, null).factors,
        'snowCover',
      );
    expect(on(3, ['mountain-biking'])?.severity).toBe('caution');
    expect(on(10, ['mountain-biking'])?.severity).toBe('bad');
    expect(on(10, ['trailrunning'])?.severity).toBe('bad');
    expect(on(10, ['hiking'])?.severity).toBe('caution');
    expect(on(30, ['paragliding'])).toBeUndefined();
  });

  it('should judge a tour without an activity as a hike, and say so', () => {
    const result = assessDay(tour({ tourTypes: [] }), input({ snowDepth: 84 }), null, null);
    expect(kinds(result.factors)).toContain('noActivity');
    expect(result.verdict).toBe('poor');
  });

  it('should warn of ice on wet ground below freezing', () => {
    const run = tour({ tourTypes: ['trailrunning'] });
    const glazed = input(
      { tempMin: -1, tempMax: 2, snowDepth: 0 },
      { before: [day({ precipitation: 7 })] },
    );
    expect(factor(assessDay(run, glazed, null, null).factors, 'ice')?.severity).toBe('caution');
    const dry = input({ tempMin: -1, snowDepth: 0 });
    expect(kinds(assessDay(run, dry, null, null).factors)).not.toContain('ice');
  });

  it('should take cold rain from 1 mm on foot', () => {
    const cold = input({ precipitation: 1.8, tempMax: 5, snowDepth: 0 });
    expect(
      factor(assessDay(tour({ tourTypes: ['hiking'] }), cold, null, null).factors, 'precipitation'),
    ).toMatchObject({
      severity: 'caution',
      cold: true,
    });
  });

  it('should remember three days of rain on a bike trail', () => {
    const soaked = input(
      { snowDepth: 0 },
      {
        before: [day({ precipitation: 5 }), day({ precipitation: 74 }), day({ precipitation: 19 })],
      },
    );
    expect(
      factor(
        assessDay(tour({ tourTypes: ['mountain-biking'] }), soaked, null, null).factors,
        'wetBefore',
      ),
    ).toMatchObject({
      severity: 'bad',
      days: 3,
      mm: 98,
    });
  });

  it('should warn the day after a dump of the two days’ new snow (27 cm, then 11 cm)', () => {
    const monday = input({ snowfall: 11 }, { before: [day({ snowfall: 27 })] });
    expect(
      factor(assessDay(tour(), monday, bulletin(1), REGION).factors, 'freshSnow'),
    ).toMatchObject({
      severity: 'caution',
      cm: 38,
    });
  });

  it('should warn of new snow on the day it falls, and keep a dump mixed (owner, O-4)', () => {
    expect(
      factor(assessDay(tour(), input({ snowfall: 38 }), bulletin(1), REGION).factors, 'freshSnow')
        ?.severity,
    ).toBe('caution');
    expect(assessDay(tour(), input({ snowfall: 55 }), bulletin(1), REGION).verdict).toBe('mixed');
  });

  it('should warn a high route of new snow, and a climb of showers and a freezing level above it', () => {
    const route = tour({ tourTypes: ['mountaineering'], elevation: 3000 });
    expect(
      factor(assessDay(route, input({ snowfall: 12 }), bulletin(1), REGION).factors, 'newSnow')
        ?.severity,
    ).toBe('caution');
    const climb = tour({ tourTypes: ['climbing'], elevation: 2100 });
    const showers = assessDay(
      climb,
      input({ code: 80, precipitation: 1.5, snowDepth: 0, freezingLevel: 2600 }),
      null,
      null,
    );
    expect(factor(showers.factors, 'sky')?.severity).toBe('caution');
    expect(kinds(showers.factors)).toContain('freezingAbove');
  });

  it('should apply saved seasons to an undated tour only', () => {
    const dated = tour({
      tourTypes: ['hiking'],
      seasons: ['summer'],
      plannedDate: new Date('2027-07-01'),
    });
    expect(kinds(assessDay(dated, input({ snowDepth: 0 }), null, null).factors)).not.toContain(
      'season',
    );
  });
});

describe('regionAt', () => {
  const square = (lng: number, lat: number, size: number): [number, number][] => [
    [lng, lat],
    [lng + size, lat],
    [lng + size, lat + size],
    [lng, lat + size],
    [lng, lat],
  ];

  it('should treat a hole as outside its region and find any part of a multi-part region', () => {
    const outlines: RegionOutlines = {
      'CH-1': [[square(7, 46, 2), square(7.5, 46.5, 0.5)]],
      'CH-2': [[square(10, 46, 1)], [square(12, 46, 1)]],
    };
    expect(regionAt({ lng: 7.75, lat: 46.75 }, outlines)).toBeNull();
    expect(regionAt({ lng: 7.2, lat: 46.2 }, outlines)).toBe('CH-1');
    expect(regionAt({ lng: 12.5, lat: 46.5 }, outlines)).toBe('CH-2');
  });
});

describe('tourConditions', () => {
  const forecast = week();
  const avalanche = bulletin(2);

  it('should say nothing about a done tour', () => {
    expect(
      tourConditions(tour({ completed: true }), { goal: forecast }, avalanche, REGION, TODAY),
    ).toEqual({
      kind: 'none',
    });
  });

  it('should wait until every place it needs has a forecast', () => {
    const traverse = tour({ startPoint: { lng: 8, lat: 46.2 } });
    expect(tourConditions(traverse, { goal: forecast }, avalanche, REGION, TODAY)).toEqual({
      kind: 'pending',
    });
  });

  it('should judge every day from today, yesterday only as the day before', () => {
    const snowedYesterday = week((i) => (i === -1 ? { snowfall: 30 } : {}));
    const result = tourConditions(tour(), { goal: snowedYesterday }, avalanche, REGION, TODAY);
    expect(result.kind === 'ready' && result.days.map((d) => d.day)).toEqual(
      Array.from({ length: 7 }, (_, i) => addDays(TODAY, i)),
    );
    expect(result.kind === 'ready' && kinds(result.days[0]!.factors)).toContain('freshSnow');
  });

  it('should mark the planned days in the forecast, and a plan beyond it', () => {
    const span = tour({ plannedDate: new Date('2026-12-19'), endDate: new Date('2026-12-20') });
    const result = tourConditions(span, { goal: forecast }, avalanche, REGION, TODAY);
    expect(result).toMatchObject({ planned: ['2026-12-19', '2026-12-20'], plannedLater: null });
    const far = tour({ plannedDate: new Date('2027-01-05') });
    expect(tourConditions(far, { goal: forecast }, avalanche, REGION, TODAY)).toMatchObject({
      planned: [],
      plannedLater: '2027-01-05',
    });
  });

  it('should drop last season’s bulletin rather than rate today by it', () => {
    const old = bulletin(4, '2026-04-30');
    const result = tourConditions(tour(), { goal: forecast }, old, REGION, TODAY);
    const first = result.kind === 'ready' ? result.days[0]! : null;
    expect(factor(first!.factors, 'avalancheNone')?.region).toBeNull();
  });
});

describe('recommendedOnDay (owner, 2026-12-18)', () => {
  const calm = week();
  const entry = (
    id: string,
    area: string | null,
    forecast: Forecast,
    extra: Partial<Tour> = {},
  ) => {
    const t = tour({ id, name: id, ...extra });
    return {
      tour: t,
      area,
      conditions: tourConditions(t, { goal: forecast }, bulletin(1), REGION, TODAY),
    };
  };

  it('should list the best-suited tours first, leave poor ones out, and stop at five', () => {
    const stormy = week((i) => (i === 0 ? { gusts: 90 } : {}));
    const breezy = week((i) => (i === 0 ? { gusts: 45, snowDepth: 0 } : {}));
    const windy = week((i) => (i === 0 ? { gusts: 50, snowDepth: 0 } : {}));
    const entries = [
      entry('storm', 'CH-422', stormy),
      entry('mixed-a', 'CH-423', breezy, { tourTypes: ['hiking'] }),
      entry('good-b', 'CH-423', calm),
      entry('good-a', 'CH-511', calm),
      entry('mixed-b', null, windy, { tourTypes: ['hiking'], startPoint: null }),
      entry('done', 'CH-423', calm, { completed: true }),
      { tour: tour({ id: 'loading' }), area: 'CH-511', conditions: { kind: 'pending' as const } },
    ];
    expect(recommendedOnDay(entries, TODAY).map((r) => [r.tour.id, r.assessment.verdict])).toEqual([
      ['good-a', 'good'],
      ['good-b', 'good'],
      ['mixed-a', 'good'],
      ['mixed-b', 'mixed'],
    ]);
    const many = Array.from({ length: 8 }, (_, i) => entry(`t${i}`, 'CH-423', calm));
    expect(recommendedOnDay(many, TODAY)).toHaveLength(5);
  });

  it('should rank mixed tours by their score: the nearer their limits, the lower (O-21)', () => {
    // Both mixed for the gusts alone: 41 km/h is just past 40, 58 nearly poor at 60.
    const near = week((i) => (i === 0 ? { gusts: 41 } : {}));
    const far = week((i) => (i === 0 ? { gusts: 58 } : {}));
    const ranked = recommendedOnDay([entry('far', null, far), entry('near', null, near)], TODAY);
    expect(ranked.map((r) => [r.tour.id, r.assessment.verdict])).toEqual([
      ['near', 'mixed'],
      ['far', 'mixed'],
    ]);
    expect(ranked[0]!.assessment.score).toBeGreaterThan(ranked[1]!.assessment.score);
    // A second caution costs more.
    const one = week((i) => (i === 0 ? { gusts: 55, snowDepth: 0 } : {}));
    const two = week((i) => (i === 0 ? { gusts: 55, precipitation: 3, snowDepth: 0 } : {}));
    const hike = { tourTypes: ['hiking'] as Tour['tourTypes'] };
    expect(
      recommendedOnDay([entry('two', null, two, hike), entry('one', null, one, hike)], TODAY).map(
        (r) => r.tour.id,
      ),
    ).toEqual(['one', 'two']);
  });

  it('should score a good day close to every limit below a calm one, still good', () => {
    // Gusts 38 of 40, new snow 28 of 30, base 32 over 30: good, at the edge of mixed.
    const edge = week((i) =>
      i === 0 ? { gusts: 38, snowDepth: 32 } : i === -1 ? { snowfall: 28 } : {},
    );
    const ranked = recommendedOnDay([entry('edge', null, edge), entry('calm', null, calm)], TODAY);
    expect(ranked.map((r) => [r.tour.id, r.assessment.verdict])).toEqual([
      ['calm', 'good'],
      ['edge', 'good'],
    ]);
    expect(ranked[0]!.assessment.score).toBe(100);
    expect(ranked[1]!.assessment.score).toBeLessThan(90);
    expect(ranked[1]!.assessment.score).toBeGreaterThanOrEqual(67);
  });

  it('should weigh the avalanche danger: level 3 on a calm day below gusts of 45 km/h', () => {
    const gusty = week((i) => (i === 0 ? { gusts: 45 } : {}));
    const at = (id: string, forecast: Forecast, level: 1 | 3) => {
      const t = tour({ id, name: id });
      return {
        tour: t,
        area: null,
        conditions: tourConditions(t, { goal: forecast }, bulletin(level), REGION, TODAY),
      };
    };
    expect(
      recommendedOnDay([at('a-high', week(), 3), at('b-gusty', gusty, 1)], TODAY).map(
        (r) => r.tour.id,
      ),
    ).toEqual(['b-gusty', 'a-high']);
  });

  it('should recommend nothing on a day nothing suits', () => {
    const stormy = week(() => ({ gusts: 95 }));
    expect(
      recommendedOnDay([entry('a', 'CH-423', stormy), entry('b', 'CH-422', stormy)], TODAY),
    ).toEqual([]);
  });
});

describe('statusDay', () => {
  it('should give My Tours the planned day in the forecast, else today', () => {
    const forecast = week();
    const planned = tour({ plannedDate: new Date(addDays(TODAY, 2)) });
    const later = tour({ plannedDate: new Date('2027-02-01') });
    expect(
      statusDay(tourConditions(planned, { goal: forecast }, bulletin(1), REGION, TODAY))?.day,
    ).toBe(addDays(TODAY, 2));
    expect(
      statusDay(tourConditions(later, { goal: forecast }, bulletin(1), REGION, TODAY))?.day,
    ).toBe(TODAY);
    expect(statusDay({ kind: 'pending' })).toBeNull();
  });
});

describe('skis in snowfall (owner, 2026-12-18, O-4)', () => {
  // 14 cm of snow is 20 mm of water: all of the day's precipitation fell as snow.
  const snowing = { code: 73, precipitation: 20, snowfall: 14 };

  it('should call heavy snowfall mixed, not poor, while rain on skis stays poor', () => {
    const snowy = assessDay(tour(), input(snowing), bulletin(1), REGION);
    expect(factor(snowy.factors, 'precipitation')?.severity).toBe('caution');
    expect(snowy.verdict).toBe('mixed');
    const rain = assessDay(tour(), input({ code: 63, precipitation: 15 }), bulletin(1), REGION);
    expect(rain.verdict).toBe('poor');
    // Mostly rain with a little snow on top is still rain.
    const sleet = assessDay(tour(), input({ precipitation: 16, snowfall: 2 }), bulletin(1), REGION);
    expect(factor(sleet.factors, 'precipitation')?.severity).toBe('bad');
  });

  it('should call snowfall in strong gusts poor, and the same snowfall in a breeze mixed', () => {
    const storm = assessDay(tour(), input({ ...snowing, gusts: 45 }), bulletin(1), REGION);
    expect(factor(storm.factors, 'snowWind')).toMatchObject({ severity: 'bad', gusts: 45 });
    expect(storm.verdict).toBe('poor');
    const breeze = assessDay(tour(), input({ ...snowing, gusts: 30 }), bulletin(1), REGION);
    expect(kinds(breeze.factors)).not.toContain('snowWind');
    expect(breeze.verdict).toBe('mixed');
    // Wind without snow is the wind's own rule: 45 km/h is mixed on skis.
    expect(assessDay(tour(), input({ gusts: 45 }), bulletin(1), REGION).verdict).toBe('mixed');
  });

  it('should not apply the ski rules to a hike in the same snowfall', () => {
    const hike = tour({ tourTypes: ['hiking'] });
    const day = assessDay(hike, input({ ...snowing, gusts: 45, snowDepth: 0 }), null, null);
    expect(kinds(day.factors)).not.toContain('snowWind');
    expect(factor(day.factors, 'precipitation')?.severity).toBe('bad');
  });
});

describe('snowfall and rain on skis by their own limits (owner, 2026-12-18, O-12)', () => {
  it('should keep snowfall good up to 10 mm, and take rain from 2 mm', () => {
    // 7 cm of snow are 10 mm of water.
    const light = assessDay(
      tour(),
      input({ code: 73, precipitation: 9, snowfall: 6.3 }),
      null,
      null,
    );
    expect(factor(light.factors, 'precipitation')?.severity).toBe('good');
    const ten = assessDay(tour(), input({ code: 73, precipitation: 10, snowfall: 7 }), null, null);
    expect(factor(ten.factors, 'precipitation')).toMatchObject({
      severity: 'caution',
      snowy: true,
    });
    const rain = assessDay(tour(), input({ code: 61, precipitation: 3 }), null, null);
    expect(factor(rain.factors, 'precipitation')).toMatchObject({
      severity: 'caution',
      snowy: false,
    });
  });

  it('should let a snowy day stay good when the user sets snowfall to never', () => {
    const never = { skitour: { snowfall: { caution: null, bad: null } } };
    const dump = assessDay(
      tour(),
      input({ code: 75, precipitation: 30, snowfall: 21 }),
      null,
      null,
      never,
    );
    expect(factor(dump.factors, 'precipitation')?.severity).toBe('good');
  });
});

describe('the user’s own limits (owner, 2026-12-18, O-5)', () => {
  it('should keep a powder day good when mixed for new snow is set to never', () => {
    const powder = { skitour: { newSnow: { caution: null, bad: null } } };
    const day = assessDay(tour(), input({ snowfall: 40 }), bulletin(1), REGION, powder);
    expect(factor(day.factors, 'freshSnow')?.severity).toBe('info');
    expect(day.verdict).toBe('good');
  });

  it('should judge by the user’s gust limit, and a tour of two activities by the stricter', () => {
    const hike = tour({ tourTypes: ['hiking'] });
    const breezy = input({ gusts: 35, snowDepth: 0 });
    expect(assessDay(hike, breezy, null, null).verdict).toBe('good');
    const own = { hiking: { gusts: { caution: 30, bad: 70 } } };
    expect(assessDay(hike, breezy, null, null, own).verdict).toBe('mixed');
    // Running's own limit (40) is laxer than the hiker's 30: the hike's wins on a tour of both.
    const both = tour({ tourTypes: ['hiking', 'trailrunning'] });
    expect(assessDay(both, breezy, null, null, own).verdict).toBe('mixed');
  });

  it('should take the higher ski base of two ski activities, and let the avalanche level be set', () => {
    const shallow = input({ snowDepth: 45 });
    const deep = { skitour: { snowCover: { caution: 50, bad: 10 } } };
    const two = tour({ tourTypes: ['skitour', 'splitboarding'] });
    expect(
      factor(assessDay(two, shallow, bulletin(1), REGION, deep).factors, 'snowCover')?.severity,
    ).toBe('caution');
    const careful = { skitour: { avalanche: { caution: 2, bad: 3 } } };
    expect(assessDay(tour(), input(), bulletin(3), REGION, careful).verdict).toBe('poor');
    expect(assessDay(tour(), input(), bulletin(2), REGION, careful).verdict).toBe('mixed');
  });

  it('should pass the limits through every day of a tour', () => {
    const windy = week(() => ({ gusts: 35, snowDepth: 0 }));
    const hike = tour({ tourTypes: ['hiking'] });
    const own = { hiking: { gusts: { caution: 30, bad: 70 } } };
    const result = tourConditions(hike, { goal: windy }, null, null, TODAY, own);
    expect(result.kind === 'ready' && result.days.every((d) => d.verdict === 'mixed')).toBe(true);
  });
});
