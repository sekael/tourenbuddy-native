import { sessionUser } from '@/core/auth/session-user';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { ToursRepositoryImpl } from '@/features/tours/data/repositories/tours-repository-impl';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';

// The repository stands in for Supabase.
jest.mock('@/features/tours/data/repositories/tours-repository-impl');

const repo = ToursRepositoryImpl.prototype as jest.Mocked<ToursRepositoryImpl>;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  jest.clearAllMocks();
  sessionUser.setState({ id: 'me' });
  repo.listToursForUser.mockResolvedValue([]);
  repo.listFriendTours.mockResolvedValue([]);
});

afterEach(() => useToursStore.getState().clear());

describe("friends' tours follow the friend set (#100)", () => {
  it("should load friends' tours again when a friendship ends, so a shared tour does not stay", async () => {
    useFriendshipsStore.setState({ friendUserIds: new Set(['friend']) });
    useToursStore.getState().start();
    await settle();
    repo.listFriendTours.mockClear();

    useFriendshipsStore.setState({ friendUserIds: new Set() });
    await settle();

    expect(repo.listFriendTours).toHaveBeenCalledTimes(1);
  });

  it('should not load them again for a friendship change after sign-out', async () => {
    useToursStore.getState().start();
    await settle();
    useToursStore.getState().clear();
    repo.listFriendTours.mockClear();

    useFriendshipsStore.setState({ friendUserIds: new Set(['other']) });
    await settle();

    expect(repo.listFriendTours).not.toHaveBeenCalled();
  });
});

describe("a load of the friends' tours that a newer one overtook (#100)", () => {
  const tour = { id: 'shared', tourTypes: [] } as never;

  it('should be done only once the newest list is in, so its caller never reads the list from before', async () => {
    let answerFirst!: (tours: never[]) => void;
    let answerNewest!: (tours: never[]) => void;
    repo.listFriendTours
      .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
      .mockReturnValueOnce(new Promise((resolve) => (answerNewest = resolve)));
    let seenByCaller: number | null = null;

    const first = useToursStore.getState().loadFriendTours();
    void first.then(() => (seenByCaller = useToursStore.getState().friendTours.length));
    void useToursStore.getState().loadFriendTours();
    answerFirst([tour]);
    await settle();

    expect(seenByCaller).toBeNull();

    answerNewest([tour]);
    await settle();

    expect(seenByCaller).toBe(1);
  });

  it('should still be done when the newest load fails', async () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    let answerFirst!: (tours: never[]) => void;
    repo.listFriendTours
      .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
      .mockRejectedValueOnce(new Error('offline'));

    const first = useToursStore.getState().loadFriendTours();
    void useToursStore.getState().loadFriendTours();
    answerFirst([tour]);

    await expect(first).resolves.toBeUndefined();
    logged.mockRestore();
  });

  // Code review: sign-out overtakes a running load without starting a newer one. The load then
  // waited for the newest load, which was itself, and whoever awaited it never went on.
  it('should be done after a sign-out that came while it ran', async () => {
    let answer!: (tours: never[]) => void;
    repo.listFriendTours.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    let done = false;

    void useToursStore
      .getState()
      .loadFriendTours()
      .then(() => (done = true));
    useToursStore.getState().clear();
    answer([tour]);
    await settle();

    expect(done).toBe(true);
    expect(useToursStore.getState().friendTours).toEqual([]);
  });
});
