import { TourLinksRepositoryImpl } from '@/features/tour-links/data/repositories/tour-links-repository-impl';

const mockFrom = jest.fn();

jest.mock('@/core/supabase', () => ({
  supabase: { from: (...args: unknown[]) => mockFrom(...args) },
}));

// A query that knows no id list (`in`, `or`): one would throw here, as the API refused it once
// the list made the address longer than 8,000 characters (#100). Like the API it answers a page
// of the rows, and never more than its cap.
const CAP = 1000;
function answer(rows: unknown[]) {
  let page = rows.slice(0, CAP);
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    range: (from: number, to: number) => {
      page = rows.slice(from, Math.min(to + 1, from + CAP));
      return query;
    },
    then: (done: (result: { data: unknown[]; error: null }) => void) =>
      done({ data: page, error: null }),
  };
  return query;
}

const manyTours = Array.from({ length: 300 }, (_, i) => `tour-${i}`);
const request = (id: string, initiator: string, target: string) => ({
  id,
  initiator_tour_id: initiator,
  target_tour_id: target,
  status: 'pending',
  created_at: '2026-12-23T08:00:00Z',
  resolved_at: null,
});
const member = (group: string, tour: string) => ({
  group_id: group,
  tour_id: tour,
  joined_at: '2026-12-23T08:00:00Z',
});

describe('TourLinksRepositoryImpl: reads for an account with many tours', () => {
  const repo = new TourLinksRepositoryImpl();

  it('should read pending requests without an id list and keep those of the given tours', async () => {
    mockFrom.mockReturnValue(
      answer([
        request('in', 'friend-tour', 'tour-299'),
        request('out', 'tour-0', 'friend-tour'),
        request('other', 'friend-tour', 'not-asked-for'),
      ]),
    );

    const requests = await repo.listPendingRequestsForTours(manyTours);

    expect(requests.map((r) => r.id)).toEqual(['in', 'out']);
  });

  it('should read link groups without an id list and keep the siblings of the given tours', async () => {
    mockFrom.mockReturnValue(
      answer([
        member('g1', 'tour-7'),
        member('g1', 'friend-tour'),
        member('g2', 'not-asked-for'),
        member('g2', 'friend-tour-2'),
      ]),
    );

    const members = await repo.listGroupsForTours(manyTours);

    expect(members.map((m) => `${m.groupId}:${m.tourId}`)).toEqual(['g1:tour-7', 'g1:friend-tour']);
  });

  // Code review: without a filter the answer is as long as the account's links, and the API cuts
  // it at its cap without an error.
  it("should read every member past the API's cap, page by page", async () => {
    const rows = Array.from({ length: 1250 }, (_, i) => member(`g${i}`, `tour-${i % 300}`));
    mockFrom.mockImplementation(() => answer(rows));

    const members = await repo.listGroupsForTours(manyTours);

    expect(members).toHaveLength(1250);
  });

  it('should read every pending request past the cap', async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => request(`r${i}`, 'tour-1', `friend-${i}`));
    mockFrom.mockImplementation(() => answer(rows));

    expect(await repo.listPendingRequestsForTours(manyTours)).toHaveLength(1001);
  });

  it('should ask nothing when the account has no tour', async () => {
    mockFrom.mockClear();

    expect(await repo.listPendingRequestsForTours([])).toEqual([]);
    expect(await repo.listGroupsForTours([])).toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
