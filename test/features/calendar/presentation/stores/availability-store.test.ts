import { sessionTrust } from '@/core/auth/session-trust';
import { sessionUser } from '@/core/auth/session-user';
import { connectivity } from '@/core/offline/online';
import { registerReplay } from '@/core/offline/replay';
import type { WriteQueueEntry } from '@/core/offline/write-queue';
import { SupabaseAvailabilityRepository } from '@/features/calendar/data/repositories/availability-repository-impl';
import { useAvailabilityStore } from '@/features/calendar/presentation/stores/availability-store';

// The repository stands in for Supabase; the replay handler is caught as the store registers it.
jest.mock('@/features/calendar/data/repositories/availability-repository-impl');
jest.mock('@/core/offline/replay', () => ({
  registerReplay: jest.fn(),
  flushThenRefetch: jest.fn(),
}));

const repo =
  SupabaseAvailabilityRepository.prototype as jest.Mocked<SupabaseAvailabilityRepository>;
const replay = (jest
  .mocked(registerReplay)
  .mock.calls.find(([kind]) => kind === 'availability')?.[1] ?? (() => Promise.resolve())) as (
  entry: WriteQueueEntry,
) => Promise<void>;
const entry = (payload: unknown) =>
  ({ kind: 'availability', op: 'update', payload, entityId: 'me' }) as WriteQueueEntry;

const store = () => useAvailabilityStore.getState();

beforeEach(() => {
  jest.clearAllMocks();
  sessionUser.setState({ id: 'me' });
  connectivity.setState({ online: true });
  sessionTrust.setState({ unverified: false });
  store().clear();
  repo.listOwnFrom.mockResolvedValue([]);
  repo.save.mockResolvedValue();
});

describe('activity preferences on free days (#34)', () => {
  it('should save a new day with its activities, in the app order whatever the tap order', async () => {
    store().enterEdit();
    store().toggleDay('2099-01-03');
    store().toggleType('2099-01-03', 'hiking');
    store().toggleType('2099-01-03', 'skitour');

    expect(await store().save()).toBe(true);
    expect(repo.save).toHaveBeenCalledWith(['2099-01-03'], [], {
      '2099-01-03': ['skitour', 'hiking'],
    });
  });

  it('should save a change of activities alone, the days unchanged', async () => {
    repo.listOwnFrom.mockResolvedValue([{ date: '2099-01-03', tourTypes: ['climbing'] }]);
    await store().load();
    store().enterEdit();
    store().toggleType('2099-01-03', 'climbing');

    expect(await store().save()).toBe(true);
    expect(repo.save).toHaveBeenCalledWith([], [], { '2099-01-03': [] });
  });

  it('should not call the server when nothing changed', async () => {
    repo.listOwnFrom.mockResolvedValue([{ date: '2099-01-03', tourTypes: ['climbing'] }]);
    await store().load();
    store().enterEdit();
    // On and off again: the same as before.
    store().toggleType('2099-01-03', 'hiking');
    store().toggleType('2099-01-03', 'hiking');

    expect(await store().save()).toBe(true);
    expect(repo.save).not.toHaveBeenCalled();
    expect(store().editing).toBe(false);
  });

  it('should keep a day’s activities when it is cleared and marked again in the same edit', () => {
    store().enterEdit();
    store().toggleDay('2099-01-03');
    store().toggleType('2099-01-03', 'paragliding');
    store().toggleDay('2099-01-03');
    store().toggleDay('2099-01-03');

    expect(store().workingTypes['2099-01-03']).toEqual(['paragliding']);
  });

  it('should leave the saved activities alone when the edit is cancelled', async () => {
    repo.listOwnFrom.mockResolvedValue([{ date: '2099-01-03', tourTypes: ['climbing'] }]);
    await store().load();
    store().enterEdit();
    store().toggleType('2099-01-03', 'hiking');
    store().cancel();

    expect(store().savedTypes).toEqual({ '2099-01-03': ['climbing'] });
  });

  it('should keep the edit open and say so when the save fails', async () => {
    repo.save.mockRejectedValueOnce(new Error('network'));
    store().enterEdit();
    store().toggleDay('2099-01-03');

    expect(await store().save()).toBe(false);
    expect(store().editing).toBe(true);
    expect(store().error).toBe('network');
    expect(store().savedDays.has('2099-01-03')).toBe(false);
  });
});

describe('an offline availability save replayed', () => {
  it('should replay a save queued by a build before #34 (days only)', async () => {
    repo.listOwnFrom.mockResolvedValue([{ date: '2099-01-01', tourTypes: ['hiking'] }]);

    await replay(entry(['2099-01-02']));

    expect(repo.save).toHaveBeenCalledWith(['2099-01-02'], ['2099-01-01'], {});
  });

  it('should replay changed activities even when the days match the server', async () => {
    repo.listOwnFrom.mockResolvedValue([{ date: '2099-01-01', tourTypes: [] }]);

    await replay(entry({ days: ['2099-01-01'], types: { '2099-01-01': ['skiing'] } }));

    expect(repo.save).toHaveBeenCalledWith([], [], { '2099-01-01': ['skiing'] });
  });

  it('should not write when an old-style save matches the server already', async () => {
    repo.listOwnFrom.mockResolvedValue([{ date: '2099-01-01', tourTypes: [] }]);

    await replay(entry(['2099-01-01']));

    expect(repo.save).not.toHaveBeenCalled();
  });
});
