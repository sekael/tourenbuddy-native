import { parseEnv } from '@/core/env';

const valid = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://abcd.supabase.co',
  EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon',
};

describe('parseEnv', () => {
  it('should return typed values for a valid environment', () => {
    expect(parseEnv(valid)).toEqual(valid);
  });

  it('should accept the local backend over http', () => {
    const local = { ...valid, EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321' };
    expect(parseEnv(local).EXPO_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
  });

  it.each([
    ['missing', { ...valid, EXPO_PUBLIC_SUPABASE_URL: undefined }],
    ['empty (an unset CI secret)', { ...valid, EXPO_PUBLIC_SUPABASE_URL: '' }],
    ['without a scheme', { ...valid, EXPO_PUBLIC_SUPABASE_URL: 'abcd.supabase.co' }],
    ['with another scheme', { ...valid, EXPO_PUBLIC_SUPABASE_URL: 'ftp://abcd.supabase.co' }],
  ])('should name the URL when it is %s', (_, source) => {
    expect(() => parseEnv(source)).toThrow(/EXPO_PUBLIC_SUPABASE_URL/);
  });

  it('should name every bad variable at once', () => {
    expect(() => parseEnv({})).toThrow(/EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY/);
  });

  it('should reject an empty anon key', () => {
    expect(() => parseEnv({ ...valid, EXPO_PUBLIC_SUPABASE_ANON_KEY: '' })).toThrow(
      /EXPO_PUBLIC_SUPABASE_ANON_KEY/,
    );
  });

  it('should treat an empty Worker URL as unset and reject one without a scheme', () => {
    expect(
      parseEnv({ ...valid, EXPO_PUBLIC_NOTIFY_HOOK_URL: '' }).EXPO_PUBLIC_NOTIFY_HOOK_URL,
    ).toBe(undefined);
    expect(() => parseEnv({ ...valid, EXPO_PUBLIC_NOTIFY_HOOK_URL: 'worker.dev' })).toThrow(
      /EXPO_PUBLIC_NOTIFY_HOOK_URL/,
    );
  });

  // A secret saved with a trailing slash made `//calendar/sync`, which the Worker routes to its
  // email hook, without CORS headers: calendar sync failed on the preview (owner, 2026-11-30).
  it.each(['https://hook.workers.dev/', 'https://hook.workers.dev//'])(
    'should drop the trailing slash of the Worker URL %s',
    (url) => {
      expect(
        parseEnv({ ...valid, EXPO_PUBLIC_NOTIFY_HOOK_URL: url }).EXPO_PUBLIC_NOTIFY_HOOK_URL,
      ).toBe('https://hook.workers.dev');
    },
  );
});
