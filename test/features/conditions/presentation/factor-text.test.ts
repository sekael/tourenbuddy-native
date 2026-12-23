import i18n from '@/core/i18n';
import type { Factor, Recommendation } from '@/features/conditions/domain/conditions';
import {
  dayChip,
  factorLines,
  localForecastTitle,
  overviewRow,
  recommendationLabel,
  sourcesText,
  unbroken,
  whereLine,
} from '@/features/conditions/presentation/factor-text';

import { asRead } from '../../../support/as-read';

const fmt = {
  formatNumber: (n: number) => String(n),
  formatElevation: (m: number) => `${m} m`,
  formatDate: (d: Date) => d.toISOString(),
} as unknown as Parameters<typeof factorLines>[2];

describe('dayChip', () => {
  afterAll(() => i18n.changeLanguage('en'));

  it.each([
    ['de-CH', ['Heute 22.', 'Morgen 23.', 'Do 24.']],
    ['en', ['Today 22', 'Tomorrow 23', 'Thu 24']],
  ])('should write every chip the same way in %s', async (language, chips) => {
    await i18n.changeLanguage(language);
    const local = {
      formatDate: (d: Date, options: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC' }).format(d),
    } as unknown as typeof fmt;
    expect(
      ['2026-12-22', '2026-12-23', '2026-12-24'].map((d) =>
        dayChip(i18n.t, local, d, '2026-12-22'),
      ),
    ).toEqual(chips);
  });
});

describe('recommendation rows (owner, 2026-12-23: name, region, activity and score only)', () => {
  beforeAll(() => i18n.changeLanguage('en'));
  const DAY = '2026-12-23';
  const pick = (name: string | null, area: string | null, score = 97, type = 'skitour') =>
    ({
      tour: { id: name ?? 'x', name, tourTypes: [type], plannedDate: new Date(`${DAY}T00:00:00Z`) },
      area,
      assessment: {
        day: DAY,
        verdict: score > 66 ? 'good' : 'mixed',
        score,
        factors: [
          { kind: 'sky', severity: 'good', code: 0, mm: 0, tempMin: 1, tempMax: 8 },
          { kind: 'wind', severity: 'caution', gusts: 50, mean: null, direction: null },
        ],
      },
    }) as unknown as Recommendation;

  it('should show region and activity, on the planned day too', () => {
    expect(whereLine(i18n.t, pick('Wasenhorn', 'CH-111'))).toBe('Vaud Alps\u00a0· Ski Tour');
  });

  it('should not repeat the name of a tour outside every region', () => {
    expect(whereLine(i18n.t, pick('Mont Blanc', null))).toBe('Ski Tour');
  });

  it('should read the score and its colour aloud, no conditions', () => {
    const row = pick('Wasenhorn', 'CH-111', 50);
    expect(recommendationLabel(i18n.t, 'Wasenhorn', row.assessment, whereLine(i18n.t, row))).toBe(
      'Wasenhorn, Mixed, Score 50 of 100, Vaud Alps\u00a0· Ski Tour',
    );
  });

  it('should sum up a day by its best tour’s region and score, no weather', () => {
    const best = pick('A', 'CH-111');
    const row = overviewRow(
      i18n.t,
      fmt,
      [best, pick('B', 'CH-112'), pick('C', 'CH-111', 50, 'hiking')],
      DAY,
      DAY,
    );
    expect(row).toEqual({
      best: best.assessment,
      title: 'Today: Vaud Alps',
      subtitle: '2 tours: Ski Tour, Hiking',
    });
  });

  it('should have no score on a day nothing suits', () => {
    expect(overviewRow(i18n.t, fmt, [], DAY, DAY)).toMatchObject({
      best: null,
      title: 'Today: no recommendation',
    });
  });
});

describe('factorLines', () => {
  beforeAll(() => i18n.changeLanguage('en'));

  it('should name the place of weather judged away from the goal (owner, O-19)', () => {
    const factors: Factor[] = [
      {
        kind: 'sky',
        severity: 'bad',
        code: 95,
        mm: 4,
        tempMin: 8,
        tempMax: 19,
        freezingLevel: null,
        at: 'end',
        elevation: 570,
      },
      {
        kind: 'wind',
        severity: 'good',
        gusts: 10,
        mean: null,
        direction: null,
        for: 'flying',
      },
    ];
    const [sky, wind] = factorLines(factors, i18n.t, fmt);
    expect(asRead(sky!.title)).toBe('Thunderstorms, 8 to 19 °C at the end, 570 m');
    expect(asRead(wind!.title)).toBe('Gusts up to 10 km/h');
  });

  it('should speak of flying, not of wet paths, under a flight’s precipitation (round 18)', () => {
    const rain = (severity: 'caution' | 'bad', flying: boolean): Factor => ({
      kind: 'precipitation',
      severity,
      mm: severity === 'bad' ? 3.1 : 0.8,
      snowCm: 0,
      cold: false,
      snowy: false,
      flying,
    });
    const notes = factorLines(
      [rain('bad', true), rain('caution', true), rain('bad', false)],
      i18n.t,
      fmt,
    ).map((line) => line.detail);
    expect(notes).toEqual([
      'Too wet for flying',
      'Some precipitation: fly only in dry spells',
      'A lot of precipitation: poor visibility, wet paths, deep new snow',
    ]);
  });
});

describe('source notes (owner, 2026-12-21: the data source of each factor as a small note)', () => {
  beforeAll(() => i18n.changeLanguage('en'));
  const wind: Factor = {
    kind: 'wind',
    severity: 'good',
    gusts: 10,
    mean: null,
    direction: null,
    for: 'ridge',
  };
  const snow = (source?: Extract<Factor, { kind: 'snowCover' }>['source']): Factor => ({
    kind: 'snowCover',
    severity: 'good',
    cm: 30,
    need: 'snow',
    at: 'start',
    elevation: 1477,
    ...(source && { source }),
  });
  const station = {
    kind: 'station',
    day: '2026-12-21',
    cm: 30,
    provider: 'SLF',
    name: 'Simplon Dorf',
    elevation: 1470,
    km: 0.1,
  } as const;
  // As read: without the word joiners and no-break spaces that keep a name and "0.1 km" whole.
  const notes = (factors: Factor[], day = '2026-12-21', model?: 'meteoswiss' | 'other') =>
    factorLines(factors, i18n.t, fmt, { day, model }).map((line) => asRead(line.source));

  it('should give every factor a source', () => {
    const all: Factor[] = [
      wind,
      snow(),
      { kind: 'avalancheUnavailable', severity: 'caution' },
      { kind: 'avalancheNone', severity: 'info', region: null },
      { kind: 'season', severity: 'bad', seasons: ['summer'] },
      { kind: 'noActivity', severity: 'info' },
    ];
    expect(notes(all).every((note) => note.startsWith('Source: '))).toBe(true);
    expect(notes(all).slice(2)).toEqual([
      'Source: SLF avalanche bulletin',
      'Source: SLF avalanche bulletin',
      'Source: your tour',
      'Source: your tour',
    ]);
  });

  it('should name MeteoSwiss only for days its model gave', () => {
    expect(notes([wind], '2026-12-21', 'meteoswiss')).toEqual([
      'Source: MeteoSwiss forecast (ICON-CH) via Open-Meteo',
    ]);
    expect(notes([wind], '2026-12-26', 'other')).toEqual([
      "Source: weather models via Open-Meteo (past MeteoSwiss's reach)",
    ]);
  });

  it('should never let a line break split a provider’s name or a distance (rounds 2 and 3)', () => {
    const whole = (name: string) => [...name].join('\u2060');
    const sources = (lng: 'en' | 'de-CH', model: 'meteoswiss' | 'other') =>
      factorLines(
        [
          wind,
          snow(station),
          snow({ ...station, provider: 'AlpineMeteo' }),
          snow(),
          { kind: 'avalancheUnavailable', severity: 'caution' },
        ],
        i18n.getFixedT(lng),
        fmt,
        { day: '2026-12-21', model },
      ).map((line) => line.source);

    const en = [...sources('en', 'meteoswiss'), ...sources('en', 'other')].join(' ');
    const de = [...sources('de-CH', 'meteoswiss'), ...sources('de-CH', 'other')].join(' ');
    for (const name of ['AlpineMeteo', 'Open-Meteo', 'MeteoSwiss', 'ICON-CH', 'SLF'])
      expect(en).toContain(whole(name));
    expect(de).toContain(whole('MeteoSchweiz'));
    // No provider's name is left anywhere in a breakable form.
    expect(`${en} ${de}`).not.toMatch(/AlpineMeteo|Open-Meteo|MeteoSchweiz|MeteoSwiss|ICON-CH|SLF/);
    expect(en).toContain('0.1\u00a0km');
  });

  it('should hold every number to its unit, and never split km/h (round 5, F-G4-unit-split)', () => {
    const [sky, wind] = factorLines(
      [
        {
          kind: 'sky',
          severity: 'good',
          code: 3,
          mm: 0,
          tempMin: -9,
          tempMax: -4,
          freezingLevel: null,
        },
        { kind: 'wind', severity: 'good', gusts: 20, mean: 13, direction: null, for: 'ridge' },
      ],
      i18n.t,
      fmt,
    );
    expect(sky!.title).toContain('-4\u00a0°C');
    expect(wind!.title).toContain('20\u00a0km/\u2060h');
  });

  it('should keep the names whole in the weather line and the forecast link too (round 4)', () => {
    const breakable = /AlpineMeteo|Open-Meteo|MeteoSchweiz|MeteoSwiss|ICON-CH/;
    const at = { ...fmt, formatDate: () => 'Tue 05:55' };
    for (const lng of ['en', 'de-CH'] as const) {
      const t = i18n.getFixedT(lng);
      const line = sourcesText(t, at, Date.UTC(2026, 11, 22, 5, 55), { day: '2026-12-22' });
      expect(line.replace(/\u2060/g, '')).toContain('Open-Meteo.com');
      expect(line).not.toMatch(breakable);
      expect(sourcesText(t, at, Date.UTC(2026, 11, 22), null, true)).not.toMatch(breakable);
      expect(localForecastTitle(t, fmt, null)).not.toMatch(breakable);
      expect(unbroken(t('conditions.score.help.intro'))).not.toMatch(breakable);
    }
  });

  it('should name the station or the map a snow depth comes from, and say when it is carried on', () => {
    expect(notes([snow(station)])).toEqual([
      'Source: SLF station Simplon Dorf (1470 m, 0.1 km away)',
    ]);
    expect(notes([snow(station)], '2026-12-23')[0]).toMatch(
      /^Source: SLF station Simplon Dorf \(1470 m, 0.1 km away\) on .+, carried on by the forecast$/,
    );
    // Abroad, AlpineMeteo's network (#88 follow-up, 2026-12-22).
    const abroad = {
      ...station,
      provider: 'AlpineMeteo',
      name: 'Kühtai',
      elevation: 2020,
    } as const;
    expect(notes([snow(abroad)])).toEqual([
      'Source: AlpineMeteo station Kühtai (2020 m, 0.1 km away)',
    ]);
    const map = (low: number, high: number | null) =>
      notes([snow({ kind: 'map', day: '2026-12-21', low, high })])[0];
    expect(map(50, 80)).toMatch(/^Source: SLF snow depth map of .+ \(50–80 cm\)$/);
    expect(map(0, 5)).toMatch(/\(under 5 cm\)$/);
    expect(map(200, null)).toMatch(/\(200 cm or more\)$/);
    expect(notes([snow()])).toEqual([
      "Source: the MeteoSwiss model's snow via Open-Meteo (no measurement close by)",
    ]);
  });
});

describe('snow lines (round 1 of the follow-up)', () => {
  beforeAll(() => i18n.changeLanguage('en'));
  const cover = (
    cm: number,
    more: Partial<Extract<Factor, { kind: 'snowCover' }>> = {},
  ): Factor => ({
    kind: 'snowCover',
    severity: 'good',
    cm,
    need: 'snow',
    at: 'start',
    elevation: 1795,
    ...more,
  });

  it('should name start and end for a round trip’s start', () => {
    expect(asRead(factorLines([cover(42, { alsoEnd: true })], i18n.t, fmt)[0]!.title)).toBe(
      'Snow depth at the start and end, 1795 m: 42 cm',
    );
  });

  it('should word no snow as a depth too, with its 0 cm', () => {
    expect(factorLines([cover(0), cover(4)], i18n.t, fmt).map((l) => asRead(l.title))).toEqual([
      'Snow depth at the start, 1795 m: 0 cm (no snow)',
      'Snow depth at the start, 1795 m: 4 cm',
    ]);
  });
});
