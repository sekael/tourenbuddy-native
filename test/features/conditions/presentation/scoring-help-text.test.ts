import i18n from '@/core/i18n';
import { scoringHelp } from '@/features/conditions/presentation/scoring-help-text';

describe('scoringHelp (owner, 2026-12-19, O-21)', () => {
  beforeAll(() => i18n.changeLanguage('en'));

  it('should list the ski activities once, heaviest factor first, and every other activity', () => {
    const { groups, bands } = scoringHelp(i18n.t);
    const ski = groups.find((g) => g.types.includes('skitour'))!;
    expect(ski.types).toEqual(
      expect.arrayContaining(['skiing', 'snowboarding', 'splitboarding', 'ski-mountaineering']),
    );
    expect(ski.weights.startsWith('Avalanche danger 30 · ')).toBe(true);
    expect(groups.find((g) => g.types.includes('paragliding'))!.weights).toBe(
      'Gusts 65 · Precipitation 20 · Thunderstorm, fog, showers 15',
    );
    expect(groups.flatMap((g) => g.types)).toHaveLength(11);
    expect(bands.map((b) => [b.title, b.range])).toEqual([
      ['Good', '67–100'],
      ['Mixed', '34–66'],
      ['Poor', '0–33'],
    ]);
  });
});
