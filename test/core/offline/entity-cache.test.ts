import { getCached, keepOnlyUserCache, putCached } from '@/core/offline/entity-cache';

import { fakeTables } from '../../support/fake-tables';

describe('entity cache', () => {
  beforeEach(() => fakeTables.reset());

  it('should resolve undefined for a key that was never written', async () => {
    expect(await getCached('tours:nobody')).toBeUndefined();
  });

  it('should keep Dates, Sets and Maps through the round trip', async () => {
    const day = new Date('2026-12-24T00:00:00.000Z');
    await putCached('friends:u1', { day, ids: new Set(['a']), names: new Map([['a', 'Anna']]) });
    const back = await getCached<{ day: Date; ids: Set<string>; names: Map<string, string> }>(
      'friends:u1',
    );
    expect(back?.day).toBeInstanceOf(Date);
    expect(back?.day.getTime()).toBe(day.getTime());
    expect(back?.ids.has('a')).toBe(true);
    expect(back?.names.get('a')).toBe('Anna');
  });

  it("should keep only the signed-in user's snapshots", async () => {
    await putCached('tours:u1', [1]);
    await putCached('tours:u2', [2]);
    await putCached('contacts:u1', [3]);
    await putCached('contacts:u3', [4]);
    await keepOnlyUserCache('u2');
    expect(await getCached('tours:u1')).toBeUndefined();
    expect(await getCached('contacts:u1')).toBeUndefined();
    expect(await getCached('contacts:u3')).toBeUndefined();
    expect(await getCached('tours:u2')).toEqual([2]);
  });

  it('should keep nothing when nobody is signed in', async () => {
    await putCached('tours:u1', [1]);
    await putCached('attachments:tour-1:u2', ['topo.pdf']);
    await keepOnlyUserCache(null);
    expect(await getCached('tours:u1')).toBeUndefined();
    expect(await getCached('attachments:tour-1:u2')).toBeUndefined();
  });

  it('should not take a user whose id ends like the signed-in one for that user', async () => {
    await putCached('tours:xu2', [1]);
    await keepOnlyUserCache('u2');
    expect(await getCached('tours:xu2')).toBeUndefined();
  });

  it('should forget a snapshot an older build stored without its owner', async () => {
    await putCached('attachments:tour-1', ['passport.pdf']);
    await putCached('attachments:tour-1:u2', ['topo.pdf']);
    await keepOnlyUserCache('u2');
    expect(await getCached('attachments:tour-1')).toBeUndefined();
    expect(await getCached('attachments:tour-1:u2')).toEqual(['topo.pdf']);
  });
});
