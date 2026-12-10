// The PWA's check: something@something.tld, no spaces.
const EMAIL = /^[^\s@]+@[^\s@][^\s.@]*\.[^\s@]+$/;

export const isEmail = (value: string) => EMAIL.test(value);

/** The backend's minimum (`minimum_password_length` in `supabase/config.toml`). */
export const PASSWORD_MIN_LENGTH = 8;

/**
 * The backend's character rule (`password_requirements = "lower_upper_letters_digits_symbols"`):
 * one character of each set, ASCII only. The symbols are the server's own list, so a password
 * this accepts is never refused after the email code, when the account already exists.
 */
const REQUIRED_CHARACTERS = [
  'abcdefghijklmnopqrstuvwxyz',
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  '0123456789',
  `!@#$%^&*()_+-=[]{};'\\:"|<>?,./\`~`,
];

/** The rule a new password breaks, named as the server names it (`AuthWeakPasswordError`). */
export type PasswordProblem = 'length' | 'characters';

/** The backend's rules one by one, as a checklist shows them while the password is typed. */
export type PasswordCheck = 'length' | 'letters' | 'digit' | 'symbol';

export function passwordChecks(password: string): Record<PasswordCheck, boolean> {
  const has = (set: string) => [...password].some((c) => set.includes(c));
  const [lower, upper, digits, symbols] = REQUIRED_CHARACTERS as [string, string, string, string];
  return {
    length: password.length >= PASSWORD_MIN_LENGTH,
    letters: has(lower) && has(upper),
    digit: has(digits),
    symbol: has(symbols),
  };
}

/** The first rule the new password breaks, or null when the backend will take it. */
export function passwordProblem(password: string): PasswordProblem | null {
  const { length, ...characters } = passwordChecks(password);
  if (!length) return 'length';
  return Object.values(characters).every(Boolean) ? null : 'characters';
}

/**
 * The same rules for iOS, whose suggested strong password then satisfies them. Its symbols are a
 * subset of the server's: iOS's own `special` class also has a space, which the server doesn't
 * count.
 */
export const PASSWORD_RULES =
  `minlength: ${PASSWORD_MIN_LENGTH}; required: lower; required: upper; required: digit; ` +
  'required: [-!#$%&*+=?@^_];';
