import { sessionUser } from '@/core/auth/session-user';
import {
  claimRestored,
  handOver,
  KEPT_DRAFT_MAX_AGE_MS,
  keepSoon,
  keepWhileOpen,
  resetDrafts,
  storeOpenDrafts,
  takeKeptDraft,
} from '@/core/drafts/drafts';
import { draftStorage } from '@/core/drafts/storage';

// Unsaved forms across a restart (#40): what is written when the app goes, and who gets it back.
beforeEach(() => {
  resetDrafts();
  sessionUser.setState({ id: 'anna' });
});

describe('keeping an open form', () => {
  it('should not leave the kept draft on the device after sign-out', () => {
    keepWhileOpen('contact', () => ({ first: 'Lena', phone: '+41 79 000 00 00' }));
    storeOpenDrafts();
    expect(draftStorage.read('kept-draft')).toContain('Lena');

    sessionUser.setState({ id: null });

    expect(draftStorage.read('kept-draft')).toBeFalsy();
  });

  it('should not write a form left open at sign-out under the next account', () => {
    keepWhileOpen('contact', () => ({ first: 'Lena', phone: '+41 79 000 00 00' }));

    sessionUser.setState({ id: null });
    sessionUser.setState({ id: 'ben' });
    storeOpenDrafts();

    expect(draftStorage.read('kept-draft')).toBeFalsy();
  });

  it('should keep the newest form with unsaved values, for the signed-in user', () => {
    keepWhileOpen('tour', () => ({ name: 'Piz Palü' }));
    keepWhileOpen('contact', () => null); // open, nothing changed
    storeOpenDrafts();

    expect(takeKeptDraft('anna')).toMatchObject({
      kind: 'tour',
      userId: 'anna',
      value: { name: 'Piz Palü' },
    });
  });

  it('should drop a copy kept earlier once the form has nothing unsaved any more', () => {
    let value: object | null = { name: 'Balmhorn' };
    keepWhileOpen('tour', () => value);
    storeOpenDrafts(); // away a while
    value = null; // back, the change undone
    storeOpenDrafts();

    expect(takeKeptDraft('anna')).toBeNull();
  });

  it('should drop the kept copy when the form closes the normal way', () => {
    const close = keepWhileOpen('contact', () => ({ first: 'Lena' }));
    storeOpenDrafts();
    close(); // saved or cancelled after coming back

    expect(takeKeptDraft('anna')).toBeNull();
  });

  it('should keep the next form when the newest one fails to say what it holds', () => {
    keepWhileOpen('profile', () => ({ first: 'Anna' }));
    keepWhileOpen('tour', () => {
      throw new Error('broken');
    });
    storeOpenDrafts();

    expect(takeKeptDraft('anna')?.kind).toBe('profile');
  });

  it('should keep nothing while nobody is signed in', () => {
    sessionUser.setState({ id: null });
    keepWhileOpen('tour', () => ({ name: 'x' }));
    storeOpenDrafts();

    expect(takeKeptDraft('anna')).toBeNull();
  });
});

describe('keeping a form a moment after it changed', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('should write once typing pauses, so an app ended right after leaving keeps it', () => {
    keepWhileOpen('tour', () => ({ name: 'Piz' }));
    keepSoon();
    jest.advanceTimersByTime(500);
    keepSoon(); // still typing
    jest.advanceTimersByTime(999);
    expect(takeKeptDraft('anna')).toBeNull();

    keepSoon();
    jest.runAllTimers();
    expect(takeKeptDraft('anna')?.value).toEqual({ name: 'Piz' });
  });

  it('should never clear a kept draft the shell has not taken yet', () => {
    // The last run's, at a launch where no form is open yet and a store changes.
    const kept = { kind: 'contact', userId: 'anna', savedAt: Date.now(), value: { first: 'Lena' } };
    draftStorage.write('kept-draft', JSON.stringify(kept));
    keepSoon();
    jest.runAllTimers();

    expect(takeKeptDraft('anna')).toEqual(kept);
  });
});

describe('taking a kept draft back', () => {
  it('should give it once', () => {
    keepWhileOpen('tour', () => ({ name: 'x' }));
    storeOpenDrafts();

    expect(takeKeptDraft('anna')).not.toBeNull();
    expect(takeKeptDraft('anna')).toBeNull();
  });

  it('should never give another user’s draft, and not keep it either', () => {
    keepWhileOpen('tour', () => ({ name: 'x' }));
    storeOpenDrafts();

    expect(takeKeptDraft('ben')).toBeNull();
    expect(takeKeptDraft('anna')).toBeNull();
  });

  it('should not bring back a draft older than a day', () => {
    keepWhileOpen('tour', () => ({ name: 'x' }));
    storeOpenDrafts();

    expect(takeKeptDraft('anna', Date.now() + KEPT_DRAFT_MAX_AGE_MS + 1)).toBeNull();
  });
});

describe('handing a draft to its form', () => {
  const kept = { kind: 'contact', userId: 'anna', savedAt: 0, value: { id: 'c1' } };

  it('should go to the form it belongs to, once', () => {
    handOver(kept);

    expect(claimRestored('tour')).toBeNull();
    expect(claimRestored<{ id: string }>('contact', (v) => v.id === 'c2')).toBeNull();
    expect(claimRestored<{ id: string }>('contact', (v) => v.id === 'c1')).toEqual({ id: 'c1' });
    expect(claimRestored('contact')).toBeNull();
  });
});
