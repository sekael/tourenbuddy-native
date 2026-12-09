import {
  PASSWORD_RULES,
  passwordChecks,
  passwordProblem,
} from '@/features/auth/domain/credentials';

// The server's `lower_upper_letters_digits_symbols`: one ASCII character of each set, 8 in all.
const SERVER_SYMBOLS = `!@#$%^&*()_+-=[]{};'\\:"|<>?,./\`~`;

describe('passwordProblem', () => {
  it('should count the length before the characters', () => {
    expect(passwordProblem('Ab1-xyz')).toBe('length');
    expect(passwordProblem('')).toBe('length');
    expect(passwordProblem('Ab1-xyzw')).toBeNull();
  });

  it.each([...SERVER_SYMBOLS])('should take %j as the symbol', (symbol) => {
    expect(passwordProblem(`Abcdefg1${symbol}`)).toBeNull();
  });

  it.each([
    ['no uppercase', 'abcdefg1-'],
    ['no lowercase', 'ABCDEFG1-'],
    ['no digit', 'Abcdefgh-'],
    ['no symbol', 'Abcdefgh1'],
    ['only a space as the symbol', 'Abcdefg1 '],
    ['a symbol the server does not list', 'Abcdefg1€'],
    ['an uppercase letter the server does not count', 'Äbcdefg1-'],
  ])('should refuse a password with %s', (_, password) => {
    expect(passwordProblem(password)).toBe('characters');
  });

  it('should ask iOS only for symbols the server counts, so its strong password passes', () => {
    const custom = /required: \[([^\]]+)\];/.exec(PASSWORD_RULES)?.[1] ?? '';
    expect(custom.length).toBeGreaterThan(0);
    expect([...custom].every((c) => SERVER_SYMBOLS.includes(c))).toBe(true);
    // A password as iOS suggests one (Automatic Strong Password).
    expect(passwordProblem('vimpuz-6fyqfu-Dynbec')).toBeNull();
  });
});

describe('passwordChecks', () => {
  it('should tick each rule on its own, as the checklist shows them while typing', () => {
    expect(passwordChecks('')).toEqual({
      length: false,
      letters: false,
      digit: false,
      symbol: false,
    });
    // One case of letters is not both.
    expect(passwordChecks('abcdefgh')).toEqual({
      length: true,
      letters: false,
      digit: false,
      symbol: false,
    });
    expect(passwordChecks('aB1')).toEqual({
      length: false,
      letters: true,
      digit: true,
      symbol: false,
    });
    // Only the server's symbols and ASCII letters count, as in passwordProblem.
    expect(passwordChecks('Äbcdefg1€ ')).toMatchObject({ letters: false, symbol: false });
    expect(passwordChecks('vimpuz-6fyqfu-Dynbec')).toEqual({
      length: true,
      letters: true,
      digit: true,
      symbol: true,
    });
  });
});
