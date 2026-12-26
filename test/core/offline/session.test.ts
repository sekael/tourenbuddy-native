import { sessionUser } from '@/core/auth/session-user';
import { draftStorage } from '@/core/drafts/storage';
import { getCached, putCached } from '@/core/offline/entity-cache';
import { forgetAccounts } from '@/core/offline/session';
import { tables } from '@/core/offline/tables';

import { fakeTables } from '../../support/fake-tables';

const settle = () => new Promise((resolve) => setImmediate(resolve));

// Whoever is signed in, nothing of anybody else stays on the device (#100).
describe('offline session', () => {
  beforeEach(async () => {
    sessionUser.setState({ id: null });
    await settle();
    fakeTables.reset();
    await putCached('tours:u1', ['Piz Palü']);
    await putCached('contacts:u2', ['Lena']);
  });

  it("should delete another account's snapshots when somebody signs in after a signed-out start", async () => {
    // The first account never signed out here: its session ended while the app was closed.
    sessionUser.setState({ id: 'u2' });
    await settle();

    expect(await getCached('tours:u1')).toBeUndefined();
    expect(await getCached('contacts:u2')).toEqual(['Lena']);
  });

  it('should delete every snapshot at sign-out', async () => {
    sessionUser.setState({ id: 'u2' });
    await settle();
    sessionUser.setState({ id: null });
    await settle();

    expect(fakeTables.dump('cache').size).toBe(0);
  });

  it('should delete snapshots and the kept form when the app starts signed out', async () => {
    draftStorage.write('kept-draft', JSON.stringify({ kind: 'tour', userId: 'u1', value: 1 }));

    forgetAccounts();
    await settle();

    expect(fakeTables.dump('cache').size).toBe(0);
    expect(draftStorage.read('kept-draft')).toBeNull();
  });

  it('should keep queued writes: they replay at their user’s next sign-in', async () => {
    const db = await tables();
    await db.put('queue', '0001', JSON.stringify({ userId: 'u1' }));

    forgetAccounts();
    await settle();

    expect(fakeTables.dump('queue').size).toBe(1);
  });
});
