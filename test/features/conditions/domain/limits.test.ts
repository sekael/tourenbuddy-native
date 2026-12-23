import { parseLimits } from '@/features/conditions/data/limits-schema';
import {
  DEFAULT_LIMITS,
  isCustom,
  limitsOf,
  strictest,
  withEnd,
  withLimit,
  withoutActivity,
} from '@/features/conditions/domain/limits';

describe('strictest', () => {
  it('should take the lowest "from" value and the highest ski base, never where all say never', () => {
    expect(strictest(['hiking', 'trailrunning'], 'gusts', {})).toEqual({ caution: 40, bad: 60 });
    const deep = { splitboarding: { snowCover: { caution: 50, bad: null } } };
    expect(strictest(['skitour', 'splitboarding'], 'snowCover', deep)).toEqual({
      caution: 50,
      bad: 10,
    });
    const calm = {
      hiking: { heat: { caution: null, bad: null } },
      trailrunning: { heat: { caution: null, bad: null } },
    };
    expect(strictest(['hiking', 'trailrunning'], 'heat', calm)).toEqual({
      caution: null,
      bad: null,
    });
  });

  it('should judge an untyped tour as a hike, and say never for a factor no activity has', () => {
    expect(strictest([], 'snowCover', {})).toEqual(DEFAULT_LIMITS.hiking.snowCover);
    expect(strictest(['paragliding'], 'avalanche', {})).toEqual({ caution: null, bad: null });
  });
});

describe('limitsOf', () => {
  it('should ignore a stored factor the activity is not judged by', () => {
    const stray = { paragliding: { snowCover: { caution: 1, bad: 2 } } };
    expect(limitsOf('paragliding', stray)).toEqual(DEFAULT_LIMITS.paragliding);
    expect(isCustom('paragliding', stray)).toBe(false);
  });
});

describe('withLimit and withoutActivity', () => {
  it('should store only what differs from the defaults, and drop an activity set back', () => {
    const own = withLimit({}, 'hiking', 'gusts', { caution: 45, bad: 70 });
    expect(own).toEqual({ hiking: { gusts: { caution: 45, bad: 70 } } });
    expect(isCustom('hiking', own)).toBe(true);
    expect(withLimit(own, 'hiking', 'gusts', { caution: 50, bad: 70 })).toEqual({});
    expect(withoutActivity(own, 'hiking')).toEqual({});
  });
});

describe('withEnd', () => {
  it('should move the other end along where it would cross, never past a "never"', () => {
    expect(withEnd({ caution: 40, bad: 60 }, 'caution', 70, false)).toEqual({
      caution: 70,
      bad: 70,
    });
    expect(withEnd({ caution: 40, bad: 60 }, 'bad', 30, false)).toEqual({ caution: 30, bad: 30 });
    // A ski base: mixed under 30, poor under 10; poor under 40 takes mixed along.
    expect(withEnd({ caution: 30, bad: 10 }, 'bad', 40, true)).toEqual({ caution: 40, bad: 40 });
    expect(withEnd({ caution: null, bad: 1 }, 'bad', 5, false)).toEqual({ caution: null, bad: 5 });
    expect(withEnd({ caution: 40, bad: 60 }, 'caution', null, false)).toEqual({
      caution: null,
      bad: 60,
    });
  });
});

describe('parseLimits', () => {
  it('should read what the profile stores, and count anything else as unset', () => {
    const stored = { hiking: { gusts: { caution: 45, bad: null } } };
    expect(parseLimits(stored)).toEqual(stored);
    expect(parseLimits(null)).toEqual({});
    expect(parseLimits([1, 2])).toEqual({});
    // One unreadable entry (a newer app's, or damaged) leaves the others standing.
    expect(
      parseLimits({
        kayaking: { gusts: { caution: 1, bad: 2 } },
        hiking: { gusts: { caution: '45', bad: null }, heat: { caution: 28, bad: 32 }, fog: {} },
      }),
    ).toEqual({ hiking: { heat: { caution: 28, bad: 32 } } });
  });
});
