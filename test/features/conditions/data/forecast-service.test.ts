import { fetchForecasts, pointKey, toForecast } from '@/features/conditions/data/forecast-service';

/** One place's answer, as Open-Meteo sends it, for `days` days from 17 December. */
function location(days = 2, patch: (body: ReturnType<typeof base>) => void = () => {}) {
  const body = base(days);
  patch(body);
  return body;
}

function base(days: number) {
  const dates = Array.from({ length: days }, (_, i) => `2026-12-${17 + i}`);
  const hours = dates.flatMap((d) =>
    Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`),
  );
  return {
    latitude: 46.4,
    longitude: 7.53,
    elevation: 3243,
    daily: {
      time: dates,
      weather_code: dates.map(() => 85) as (number | null)[],
      temperature_2m_max: dates.map(() => -3.6) as (number | null)[],
      temperature_2m_min: dates.map(() => -8.8) as (number | null)[],
      precipitation_sum: dates.map(() => 0.7) as (number | null)[],
      snowfall_sum: dates.map(() => 0.49) as (number | null)[],
      wind_gusts_10m_max: dates.map(() => 70.6) as (number | null)[],
    },
    hourly: {
      time: hours,
      snow_depth: hours.map((h) => (h.endsWith('T12:00') ? 1.22 : 0)) as (number | null)[],
      freezing_level_height: hours.map(() => 2600) as (number | null)[],
    },
  };
}

describe('pointKey', () => {
  it('should keep a place to about 10 m, so it stays in its own model cell, and its height to the metre', () => {
    expect(pointKey({ lat: 46.39876, lng: 7.53412, elevation: 3243.4 })).toBe(
      '46.3988,7.5341,3243',
    );
  });

  it('should ask for the model’s own ground when the height is unknown', () => {
    expect(pointKey({ lat: 46.4, lng: 7.53, elevation: null })).toBe('46.4000,7.5300,nan');
  });
});

describe('toForecast', () => {
  it('should take the snow depth at noon, in centimetres, and each value as precisely as shown', () => {
    const [first] = toForecast(location()).days;
    // Judged as shown: whole degrees, km/h and cm, tenths of a mm (round 11, F-G14-gust-25-shown-mixed).
    expect(first).toEqual({
      day: '2026-12-17',
      code: 85,
      tempMax: -4,
      tempMin: -9,
      precipitation: 0.7,
      snowfall: 0,
      gusts: 71,
      wind: null,
      windDirection: null,
      snowDepth: 122,
      freezingLevel: 2600,
      // An answer without a model's suffix is no MeteoSwiss answer.
      model: 'other',
    });
  });

  it('should never show gusts below the wind, as a model’s two maxima can say (round 4)', () => {
    const forecast = toForecast(
      location(2, (b) => {
        Object.assign(b.daily, { wind_speed_10m_max: [11.4, 20] });
        b.daily.wind_gusts_10m_max = [9.6, 45];
      }),
    );

    expect(forecast.days.map((d) => [d.wind, d.gusts])).toEqual([
      [11, 11],
      [20, 45],
    ]);
  });

  it('should drop a day the model left a gap in rather than guess it', () => {
    const forecast = toForecast(location(2, (b) => void (b.daily.wind_gusts_10m_max[0] = null)));
    expect(forecast.days.map((d) => d.day)).toEqual(['2026-12-18']);
  });

  it('should take MeteoSwiss’s model where it reaches, and best_match after it, snow carried on', () => {
    // Four days: MeteoSwiss has the first two; best_match's own snowpack (5 cm) starts elsewhere.
    const both = (ms: (number | null)[], bm: number[]) => ({ ms, bm });
    const body = location(4);
    const daily: Record<string, (number | null)[] | string[]> = { time: body.daily.time };
    const values = {
      weather_code: both([73, 3, null, null], [3, 3, 71, 0]),
      temperature_2m_max: both([-2, -1, null, null], [5, 5, -3, -1]),
      temperature_2m_min: both([-8, -7, null, null], [0, 0, -9, -8]),
      precipitation_sum: both([6.1, 0, null, null], [0, 0, 14, 0]),
      snowfall_sum: both([4.3, 0, null, null], [0, 0, 9.8, 0]),
      wind_gusts_10m_max: both([30, 20, null, null], [10, 10, 25, 15]),
    };
    for (const [name, { ms, bm }] of Object.entries(values)) {
      daily[`${name}_meteoswiss_icon_seamless`] = ms;
      daily[`${name}_best_match`] = bm;
    }
    const hours = body.hourly.time;
    const depthAt = (byDay: (number | null)[]) =>
      hours.map((h) =>
        h.endsWith('T12:00') ? byDay[body.daily.time.indexOf(h.slice(0, 10))]! : 0,
      );
    const hourly = {
      time: hours,
      snow_depth_meteoswiss_icon_seamless: depthAt([0.7, 0.68, null, null]),
      snow_depth_best_match: depthAt([0.15, 0, 0, 0.76]),
      freezing_level_height_meteoswiss_icon_seamless: depthAt([2000, 2100, null, null]),
      freezing_level_height_best_match: depthAt([1500, 1500, 1200, 1300]),
    };
    const days = toForecast({ daily: daily as { time: string[] }, hourly }).days;
    expect(days.map((d) => [d.code, d.snowfall, d.snowDepth, d.freezingLevel])).toEqual([
      [73, 4, 70, 2000],
      [3, 0, 68, 2100],
      // best_match's day: its weather, but MeteoSwiss's last snowpack plus the new snow.
      [71, 10, 78, 1200],
      [0, 0, 78, 1300],
    ]);
    // Their source notes name MeteoSwiss only where its model gave the day.
    expect(days.map((d) => d.model)).toEqual(['meteoswiss', 'meteoswiss', 'other', 'other']);
  });

  it('should leave snow depth and freezing level unknown without a noon hour', () => {
    const forecast = toForecast(
      location(1, (b) => {
        b.hourly.time = b.hourly.time.slice(0, 6);
        b.hourly.snow_depth = b.hourly.snow_depth.slice(0, 6);
        b.hourly.freezing_level_height = b.hourly.freezing_level_height.slice(0, 6);
      }),
    );
    expect(forecast.days[0]).toMatchObject({ snowDepth: null, freezingLevel: null });
  });
});

describe('fetchForecasts', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  const respond = (body: unknown) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });
  const point = { lat: 46.4, lng: 7.53, elevation: 3243 };

  it('should read one place’s answer, which comes as an object, not a list', async () => {
    global.fetch = jest.fn().mockResolvedValue(respond(location()));
    const [forecast] = await fetchForecasts([point]);
    expect(forecast!.days).toHaveLength(2);
    const url = new URL((global.fetch as jest.Mock).mock.calls[0][0]);
    expect(url.searchParams.get('elevation')).toBe('3243');
    expect(url.searchParams.get('timezone')).toBe('Europe/Zurich');
    expect(url.searchParams.get('models')).toBe('meteoswiss_icon_seamless,best_match');
  });

  it('should ask for many places in batches and keep their order', async () => {
    const points = Array.from({ length: 51 }, (_, i) => ({ ...point, elevation: 1000 + i }));
    global.fetch = jest.fn((url: string) => {
      const heights = new URL(url).searchParams.get('elevation')!.split(',');
      return Promise.resolve(
        respond(
          heights.map((h) => location(1, (b) => void (b.daily.temperature_2m_max[0] = Number(h)))),
        ),
      );
    }) as unknown as typeof fetch;
    const forecasts = await fetchForecasts(points);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(forecasts.map((f) => f.days[0]!.tempMax)).toEqual(points.map((p) => p.elevation));
  });

  it('should fail when the service answers for other places than asked', async () => {
    global.fetch = jest.fn().mockResolvedValue(respond([location(), location()]));
    await expect(fetchForecasts([point])).rejects.toThrow('other places');
  });

  it('should fail on an error status or an unknown shape', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 429 });
    await expect(fetchForecasts([point])).rejects.toThrow('Open-Meteo 429');
    global.fetch = jest.fn().mockResolvedValue(respond({ error: true, reason: 'nope' }));
    await expect(fetchForecasts([point])).rejects.toThrow();
  });
});
