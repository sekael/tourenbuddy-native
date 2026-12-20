import i18n from '@/core/i18n';
import type { Factor } from '@/features/conditions/domain/conditions';
import { factorLines, reasonLine } from '@/features/conditions/presentation/factor-text';

const fmt = {
  formatNumber: (n: number) => String(n),
  formatElevation: (m: number) => `${m} m`,
  formatDate: (d: Date) => d.toISOString(),
} as unknown as Parameters<typeof factorLines>[2];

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
    expect(sky!.title).toBe('Thunderstorms, 8 to 19 °C at the end, 570 m');
    expect(wind!.title).toBe('Gusts up to 10 km/h');
    expect(
      reasonLine({ day: '2026-12-19', verdict: 'poor', score: 10, factors }, i18n.t, fmt),
    ).toBe('Thunderstorms at the end, 570 m');
  });
});
