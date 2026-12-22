import i18n from '@/core/i18n';
import {
  entryHint,
  factorFooter,
  parseLimit,
  rejectedHint,
  specOf,
} from '@/features/conditions/presentation/limits-text';

import { asRead } from '../../../support/as-read';

// Owner, 2026-12-21: "I was not able to say Never for certain limits that expected at least 5."
const fmt = { formatNumber: (n: number) => String(n) };

describe('parseLimit', () => {
  const gusts = specOf('splitboarding', 'gusts');
  const base = specOf('splitboarding', 'snowCover');
  const thaw = specOf('skitour', 'thaw');
  const flight = specOf('paragliding', 'precipitation');

  it('should read 0, an empty field or the word for never as never where 0 is out of range', () => {
    expect(parseLimit(gusts, false, '0')).toBeNull();
    expect(parseLimit(gusts, false, '')).toBeNull();
    expect(parseLimit(gusts, false, ' Nie ', 'nie')).toBeNull();
    expect(parseLimit(base, true, '0')).toBeNull();
    expect(parseLimit(flight, false, '0,0')).toBeNull();
  });

  it('should keep 0 °C a thaw limit, its range running below 0', () => {
    expect(parseLimit(thaw, false, '0')).toBe(0);
    expect(parseLimit(thaw, false, '-3')).toBe(-3);
  });

  it('should refuse what lies outside the range or is no number, rounding to the step first', () => {
    expect(parseLimit(gusts, false, '3')).toBeUndefined();
    expect(parseLimit(gusts, false, '999')).toBeUndefined();
    expect(parseLimit(gusts, false, 'viel')).toBeUndefined();
    // 0.2 mm rounds to 0 for a pilot: below the half millimetre, not never.
    expect(parseLimit(flight, false, '0.2')).toBeUndefined();
    expect(parseLimit(flight, false, '12,5')).toBe(12.5);
  });

  it('should keep a decimal as typed, to a tenth (7,5 °C became 8 unseen)', () => {
    expect(parseLimit(thaw, false, '7,5')).toBe(7.5);
    expect(parseLimit(gusts, false, '37.25')).toBe(37.3);
  });

  it('should let a big dump and deep trail snow be set (wider ranges)', () => {
    expect(parseLimit(specOf('splitboarding', 'snowfall'), false, '80')).toBe(80);
    expect(parseLimit(specOf('hiking', 'snowCover'), false, '80')).toBe(80);
  });
});

describe('hints', () => {
  beforeAll(() => i18n.changeLanguage('en'));

  it('should say 0 is never wherever it is', () => {
    const gusts = specOf('splitboarding', 'gusts');
    expect(asRead(rejectedHint(i18n.t, fmt, gusts, false))).toBe(
      'Not saved: enter 5 to 150 km/h, or 0 for never.',
    );
    expect(asRead(entryHint(i18n.t, fmt, gusts, false, 'Mixed from', 40))).toBe(
      'Mixed from, now 40 km/h. Between 5 and 150 km/h; 0 for never.',
    );
  });

  it('should not offer 0 as never where 0 is a value (thaw)', () => {
    expect(asRead(rejectedHint(i18n.t, fmt, specOf('skitour', 'thaw'), false))).toBe(
      'Not saved: enter -5 to 20 °C.',
    );
  });
});

describe('factorFooter', () => {
  beforeAll(() => i18n.changeLanguage('en'));
  const fmt2 = { formatNumber: (n: number) => String(n) };

  it('should say why an end moved along with the other (F-G1-poor-mixed-clamp-silent)', () => {
    expect(
      asRead(factorFooter(i18n.t, fmt2, 'skitour', 'gusts', { caution: 30, bad: 30 })),
    ).toContain('Mixed and poor both from 30 km/h: mixed never comes after poor');
    expect(
      asRead(factorFooter(i18n.t, fmt2, 'skitour', 'snowCover', { caution: 20, bad: 20 })),
    ).toContain('Mixed and poor both under 20 cm');
    expect(
      asRead(factorFooter(i18n.t, fmt2, 'skitour', 'gusts', { caution: 37, bad: 58 })),
    ).not.toContain('both');
  });
});
