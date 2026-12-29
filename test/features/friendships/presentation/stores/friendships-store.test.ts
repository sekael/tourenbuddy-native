import { sessionTrust } from '@/core/auth/session-trust';
import { sessionUser } from '@/core/auth/session-user';
import { TooManyFriendRequestsError } from '@/core/exceptions';
import { resetCachedLoad } from '@/core/offline/cached-load';
import { putCached } from '@/core/offline/entity-cache';
import { connectivity } from '@/core/offline/online';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';

import { fakeTables } from '../../../../support/fake-tables';

const mockRepository = {
  listIncoming: jest.fn(async (): Promise<unknown[]> => []),
  listFriendships: jest.fn(async (): Promise<unknown[]> => []),
  findUserByPhone: jest.fn(async (_phone: string): Promise<string | null> => null),
  findUsersByPhones: jest.fn(
    async (_phones: string[]): Promise<{ phone: string; userId: string }[]> => [],
  ),
  findPhonesByUserIds: jest.fn(
    async (_ids: string[]): Promise<{ userId: string; phone: string }[]> => [],
  ),
  sendRequest: jest.fn(async (_toUserId: string): Promise<unknown> => ({})),
};
// The store builds its repository when it loads, before `mockRepository` exists: each method
// reaches for it only when called.
jest.mock('@/features/friendships/data/repositories/friendship-repository-impl', () => ({
  FriendshipRepositoryImpl: class {
    listIncoming = () => mockRepository.listIncoming();
    listFriendships = () => mockRepository.listFriendships();
    findUserByPhone = (phone: string) => mockRepository.findUserByPhone(phone);
    findUsersByPhones = (phones: string[]) => mockRepository.findUsersByPhones(phones);
    findPhonesByUserIds = (ids: string[]) => mockRepository.findPhonesByUserIds(ids);
    sendRequest = (toUserId: string) => mockRepository.sendRequest(toUserId);
  },
}));

const BEN = '00000000-0000-4000-8000-00000000000b';
const CLARA = '00000000-0000-4000-8000-00000000000c';
const BEN_PHONE = '+41791111111';
const CLARA_PHONE = '+41793333333';
const STRANGER_PHONE = '+41792222222';

/**
 * The counted lookups (find_user_by_phone, find_users_by_phones) answer "nobody" once the day's
 * budget is spent. A friend, and whoever a request is pending with, must not depend on them: round
 * 16 deleted a friend's contact without the warning, and the friendship ended (#100).
 */
describe('friendships store: lookups with the budget spent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRepository.findUserByPhone.mockResolvedValue(null);
    mockRepository.findUsersByPhones.mockResolvedValue([]);
    mockRepository.findPhonesByUserIds.mockImplementation(async (ids) =>
      [
        { userId: BEN, phone: BEN_PHONE },
        { userId: CLARA, phone: CLARA_PHONE },
      ].filter((row) => ids.includes(row.userId)),
    );
    useFriendshipsStore.getState().clear();
    useAuthStore.setState({ user: { phone_confirmed_at: '2026-01-01' } as never });
    useFriendshipsStore.setState({
      loaded: true,
      friendUserIds: new Set([BEN]),
      pendingRequestUserIds: new Set([CLARA]),
    });
  });

  it('should name a friend by their number when the counted lookup answers nobody', async () => {
    const found = await useFriendshipsStore
      .getState()
      .findUsersByPhones([BEN_PHONE, STRANGER_PHONE]);

    expect(found).toEqual([{ phone: BEN_PHONE, userId: BEN }]);
    // The friend's number never draws on the budget.
    expect(mockRepository.findUsersByPhones).toHaveBeenCalledWith([STRANGER_PHONE]);
  });

  it('should not call the counted lookup when every number is a friend or a pending request', async () => {
    const found = await useFriendshipsStore.getState().findUsersByPhones([BEN_PHONE, CLARA_PHONE]);

    expect(found.map((f) => f.userId)).toEqual([BEN, CLARA]);
    expect(mockRepository.findUsersByPhones).not.toHaveBeenCalled();
  });

  it('should still name the friend when the counted lookup fails', async () => {
    mockRepository.findUsersByPhones.mockRejectedValue(new Error('offline'));

    const found = await useFriendshipsStore
      .getState()
      .findUsersByPhones([STRANGER_PHONE, BEN_PHONE]);

    expect(found).toEqual([{ phone: BEN_PHONE, userId: BEN }]);
  });

  it('should find a friend by a number typed the Swiss way, without the counted lookup', async () => {
    const userId = await useFriendshipsStore.getState().findUserByPhone('079 111 11 11');

    expect(userId).toBe(BEN);
    expect(mockRepository.findUserByPhone).not.toHaveBeenCalled();
  });

  it('should answer nobody for a stranger when the counted lookup does', async () => {
    expect(await useFriendshipsStore.getState().findUserByPhone(STRANGER_PHONE)).toBeNull();
    expect(mockRepository.findUserByPhone).toHaveBeenCalledWith(STRANGER_PHONE);
  });

  // The server checks at most 1,000 numbers a call and answers "nobody" for the rest.
  it('should look up a long list in calls of at most 1,000 numbers, its tail included', async () => {
    const numbers = Array.from({ length: 2300 }, (_, i) => `+4176${String(i).padStart(7, '0')}`);
    mockRepository.findUsersByPhones.mockImplementation(async (phones) =>
      phones.includes(numbers[2299]) ? [{ phone: numbers[2299], userId: CLARA }] : [],
    );

    const found = await useFriendshipsStore.getState().findUsersByPhones(numbers);

    expect(mockRepository.findUsersByPhones.mock.calls.map(([phones]) => phones.length)).toEqual([
      1000, 1000, 300,
    ]);
    expect(found).toEqual([{ phone: numbers[2299], userId: CLARA }]);
  });

  it('should keep what the earlier calls found when a later one fails', async () => {
    const numbers = Array.from({ length: 1500 }, (_, i) => `+4176${String(i).padStart(7, '0')}`);
    mockRepository.findUsersByPhones
      .mockResolvedValueOnce([{ phone: numbers[0], userId: CLARA }])
      .mockRejectedValueOnce(new Error('offline'));

    const found = await useFriendshipsStore.getState().findUsersByPhones(numbers);

    expect(found).toEqual([{ phone: numbers[0], userId: CLARA }]);
  });

  it('should ask nothing while the caller has no verified number', async () => {
    useAuthStore.setState({ user: { phone_confirmed_at: null } as never });

    expect(await useFriendshipsStore.getState().findUsersByPhones([BEN_PHONE])).toEqual([]);
    expect(mockRepository.findPhonesByUserIds).not.toHaveBeenCalled();
    expect(mockRepository.findUsersByPhones).not.toHaveBeenCalled();
  });

  it('should tell the delete question that the contact is a friend, and that a request is pending', async () => {
    useContactsStore.setState({
      contacts: [
        { id: 'c-ben', contactMethods: [{ id: 'm1', methodType: 'phone', value: BEN_PHONE }] },
        { id: 'c-clara', contactMethods: [{ id: 'm2', methodType: 'phone', value: CLARA_PHONE }] },
        {
          id: 'c-none',
          contactMethods: [{ id: 'm3', methodType: 'phone', value: STRANGER_PHONE }],
        },
      ] as never,
    });
    const relationships = useContactsStore.getState().relationshipsForContact;

    expect(await relationships('c-ben')).toMatchObject({ hasPending: false, hasFriendship: true });
    expect(await relationships('c-clara')).toMatchObject({
      hasPending: true,
      hasFriendship: false,
    });
    expect(await relationships('c-none')).toEqual({
      hasPending: false,
      hasFriendship: false,
      userId: null,
      unknown: false,
    });
    // Friends and pending requests are in the directory: the question costs no counted lookup.
    expect(mockRepository.findUsersByPhones).not.toHaveBeenCalled();
  });
});

/**
 * A friend list or friends' numbers that failed to load are no answer. Round 19 took them for
 * "no friend": a friend's contact was deleted with a plain "Delete contact?", and the server
 * ended the friendship (#100).
 */
describe('friendships store: friends that could not be loaded', () => {
  const ME = '00000000-0000-4000-8000-00000000000a';
  const friendship = { id: 'f1', requestUserId: ME, responseUserId: BEN };
  const contacts = [
    { id: 'c-ben', contactMethods: [{ id: 'm1', methodType: 'phone', value: BEN_PHONE }] },
    { id: 'c-none', contactMethods: [{ id: 'm3', methodType: 'phone', value: STRANGER_PHONE }] },
  ];
  const relationships = (id: string) => useContactsStore.getState().relationshipsForContact(id);

  beforeEach(() => {
    jest.clearAllMocks();
    fakeTables.reset();
    resetCachedLoad();
    connectivity.setState({ online: true });
    sessionTrust.setState({ unverified: false });
    mockRepository.listIncoming.mockResolvedValue([]);
    mockRepository.listFriendships.mockResolvedValue([friendship]);
    mockRepository.findUsersByPhones.mockResolvedValue([]);
    mockRepository.findPhonesByUserIds.mockResolvedValue([{ userId: BEN, phone: BEN_PHONE }]);
    useFriendshipsStore.getState().clear();
    useAuthStore.setState({ user: { id: ME, phone_confirmed_at: '2026-01-01' } as never });
    // After the auth store, which may write the id itself.
    sessionUser.setState({ id: ME });
    useContactsStore.setState({ contacts: contacts as never });
  });
  afterEach(() => {
    jest.useRealTimers();
    sessionUser.setState({ id: null });
  });

  it('should load the friends itself before it answers, and name the friend', async () => {
    expect(await relationships('c-ben')).toMatchObject({ hasFriendship: true, unknown: false });
    expect(await relationships('c-none')).toMatchObject({ hasFriendship: false, unknown: false });
  });

  it('should answer "unknown", not "no friend", when the friend list fails to load', async () => {
    mockRepository.listFriendships.mockRejectedValue(new Error('Failed to fetch'));

    expect(await useFriendshipsStore.getState().canTellFriends()).toBe(false);
    expect(await relationships('c-ben')).toMatchObject({ hasFriendship: false, unknown: true });
  });

  it("should answer from this device's copy of the list when the server cannot be reached", async () => {
    await putCached(`friendships:${ME}`, [
      { incoming: [], outgoing: [], friendships: [friendship] },
    ]);
    connectivity.setState({ online: false });

    expect(await relationships('c-ben')).toMatchObject({ hasFriendship: true, unknown: false });
  });

  it('should answer "unknown" when the friends\' numbers fail to load and the lookups are spent', async () => {
    mockRepository.findPhonesByUserIds.mockRejectedValue(new Error('Failed to fetch'));

    expect(await useFriendshipsStore.getState().canTellFriends()).toBe(false);
    expect(await relationships('c-ben')).toMatchObject({ hasFriendship: false, unknown: true });
  });

  it('should still name the friend through the counted lookup when only the directory fails', async () => {
    mockRepository.findPhonesByUserIds.mockRejectedValue(new Error('Failed to fetch'));
    mockRepository.findUsersByPhones.mockResolvedValue([{ phone: BEN_PHONE, userId: BEN }]);

    expect(await relationships('c-ben')).toMatchObject({ hasFriendship: true, unknown: false });
  });

  it('should ask again the next time, and answer once the load works', async () => {
    mockRepository.listFriendships.mockRejectedValueOnce(new Error('Failed to fetch'));

    expect(await relationships('c-ben')).toMatchObject({ unknown: true });
    expect(await relationships('c-ben')).toMatchObject({ hasFriendship: true, unknown: false });
  });

  it('should answer "unknown" after a moment when the load never comes back', async () => {
    jest.useFakeTimers();
    mockRepository.listFriendships.mockReturnValue(new Promise(() => {}));

    const answer = relationships('c-ben');
    await jest.advanceTimersByTimeAsync(1500);

    expect(await answer).toMatchObject({ hasFriendship: false, unknown: true });
  });

  it('should know there are no friends without a verified number, and ask nothing', async () => {
    useAuthStore.setState({ user: { phone_confirmed_at: null } as never });

    expect(await useFriendshipsStore.getState().canTellFriends()).toBe(true);
    expect(mockRepository.listFriendships).not.toHaveBeenCalled();
  });
});

/**
 * The server refuses the 4th request to the same person within 7 days, and the screen says so. The
 * store logged that as an error, and in development a red toast covered the message (#100).
 */
describe('friendships store: a request the server refuses on purpose', () => {
  const ME = '00000000-0000-4000-8000-00000000000a';
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    useFriendshipsStore.getState().clear();
    useAuthStore.setState({ user: { id: ME, phone_confirmed_at: '2026-01-01' } as never });
    // After the auth store, which may write the id itself.
    sessionUser.setState({ id: ME });
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
    sessionUser.setState({ id: null });
  });

  it('should pass the refusal on without logging an error, and drop the optimistic request', async () => {
    mockRepository.sendRequest.mockRejectedValue(new TooManyFriendRequestsError());

    await expect(useFriendshipsStore.getState().sendRequest(BEN)).rejects.toBeInstanceOf(
      TooManyFriendRequestsError,
    );

    expect(consoleError).not.toHaveBeenCalled();
    expect(useFriendshipsStore.getState().outgoing).toEqual([]);
  });

  it('should still log a failure nobody chose', async () => {
    mockRepository.sendRequest.mockRejectedValue(new Error('connection lost'));

    await expect(useFriendshipsStore.getState().sendRequest(BEN)).rejects.toThrow(
      'connection lost',
    );

    expect(consoleError).toHaveBeenCalledWith(
      '[FriendshipsStore]',
      'Failed to send friend request',
      expect.any(Error),
    );
  });
});
