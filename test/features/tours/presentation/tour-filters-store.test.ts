import type { Tour } from '@/features/tours/domain/entities/tour';
import {
  listEntries,
  sortEntries,
  useTourFiltersStore,
  type ListEntry,
} from '@/features/tours/presentation/stores/tour-filters-store';

const tour = (id: string, outing?: { id: string; position: number }) =>
  ({ id, userId: 'me', outing: outing ?? null }) as unknown as Tour;

describe('listEntries', () => {
  it('should count an outing as one row, as the filters’ "Show N tours" does', () => {
    const tours = [
      tour('hubeli', { id: 'o1', position: 0 }),
      tour('chrinna', { id: 'o1', position: 1 }),
      tour('schwarzmoench', { id: 'o1', position: 2 }),
      tour('cafe'),
    ];
    expect(listEntries(tours, tours)).toHaveLength(2);
  });

  it('should list an outing whose other stages are filtered out with all its stages', () => {
    const tours = [tour('a', { id: 'o1', position: 0 }), tour('b', { id: 'o1', position: 1 })];
    const [entry] = listEntries([tours[1]!], tours);
    expect(entry).toMatchObject({ kind: 'outing' });
    expect(entry!.kind === 'outing' && entry!.segments.map((s) => s.id)).toEqual(['a', 'b']);
  });
});

describe('sortEntries', () => {
  // Wednesday 3 December 2026, mid-afternoon; days at local midnight, so any time zone agrees.
  const today = new Date(2026, 11, 3, 15, 0);
  const day = (d: string) => {
    const [y, m, dd] = d.split('-').map(Number);
    return new Date(y!, m! - 1, dd);
  };
  const dated = (name: string | null, planned: string | null, end?: string) =>
    ({
      id: name ?? 'unnamed',
      userId: 'me',
      outing: null,
      name,
      plannedDate: planned ? day(planned) : null,
      endDate: end ? day(end) : null,
    }) as unknown as Tour;
  const rows = (tours: Tour[]) => listEntries(tours, tours);
  const titles = (entries: ListEntry[]) =>
    entries.map((e) => (e.kind === 'tour' ? e.tour.name : `outing:${e.key}`));

  it('should list tours ahead from the soonest, then past ones from the latest, then undated', () => {
    const tours = [
      dated('undated', null),
      dated('long ago', '2026-05-17'),
      dated('next month', '2027-01-02'),
      dated('last week', '2026-11-26'),
      dated('next week', '2026-12-09'),
    ];
    expect(titles(sortEntries(rows(tours), 'upcoming', today))).toEqual([
      'next week',
      'next month',
      'last week',
      'long ago',
      'undated',
    ]);
  });

  it('should count today and a tour still running as ahead, yesterday as past', () => {
    const tours = [
      dated('yesterday', '2026-12-02'),
      dated('running', '2026-12-01', '2026-12-04'),
      dated('today', '2026-12-03'),
      dated('ended yesterday', '2026-11-30', '2026-12-02'),
    ];
    expect(titles(sortEntries(rows(tours), 'upcoming', today))).toEqual([
      'running',
      'today',
      'yesterday',
      'ended yesterday',
    ]);
  });

  it('should order undated and same-day tours by name, unnamed last', () => {
    const tours = [
      dated(null, null),
      dated('Balmhorn', null),
      dated('Zinal', '2026-12-09'),
      dated('Abendberg', null),
      dated('Arosa', '2026-12-09'),
    ];
    expect(titles(sortEntries(rows(tours), 'upcoming', today))).toEqual([
      'Arosa',
      'Zinal',
      'Abendberg',
      'Balmhorn',
      null,
    ]);
  });

  it('should sort by name ignoring case and accents, numbers as numbers, unnamed last', () => {
    const tours = [
      dated('Tour 10', '2026-12-09'),
      dated(null, null),
      dated('balmhorn', null),
      dated('Tour 2', '2026-05-17'),
      dated('Äbeni Flue', null),
      dated('Abendberg', '2027-01-02'),
    ];
    expect(titles(sortEntries(rows(tours), 'name', today))).toEqual([
      'Abendberg',
      'Äbeni Flue',
      'balmhorn',
      'Tour 2',
      'Tour 10',
      null,
    ]);
  });

  it('should sort an outing by its own name and by its days, not by one segment', () => {
    const stage = (id: string, name: string, planned: string, position: number) =>
      ({
        ...dated(name, planned),
        id,
        outing: { id: 'o1', name: 'Haute Route', position },
      }) as unknown as Tour;
    const tours = [
      stage('s1', 'Zermatt stage', '2026-12-20', 0),
      stage('s2', 'Arolla stage', '2026-12-22', 1),
      dated('Mont Vélan', '2026-12-21'),
      dated('Gross Fiescherhorn', '2026-12-10'),
    ];
    expect(titles(sortEntries(rows(tours), 'name', today))).toEqual([
      'Gross Fiescherhorn',
      'outing:me/o1',
      'Mont Vélan',
    ]);
    // Ahead from its first day: the 20th, before the 21st.
    expect(titles(sortEntries(rows(tours), 'upcoming', today))).toEqual([
      'Gross Fiescherhorn',
      'outing:me/o1',
      'Mont Vélan',
    ]);
  });
});

describe('sort choice', () => {
  it('should survive clearing search and filters, and a friend’s tours', () => {
    const store = useTourFiltersStore.getState();
    store.setSort('name');
    store.setQuery('owned', 'x');
    store.reset();
    store.clearAll('friends');
    store.showFriendTours('friend');
    expect(useTourFiltersStore.getState().sort).toBe('name');
  });

  it('should be remembered for the next launch, and fall back to upcoming on anything else', () => {
    useTourFiltersStore.getState().setSort('name');
    jest.isolateModules(() => {
      const {
        useTourFiltersStore: relaunched,
      } = require('@/features/tours/presentation/stores/tour-filters-store');
      expect(relaunched.getState().sort).toBe('name');
    });
    require('expo-sqlite/kv-store').default.setItemSync('tours-list-sort', 'elevation');
    jest.isolateModules(() => {
      const {
        useTourFiltersStore: relaunched,
      } = require('@/features/tours/presentation/stores/tour-filters-store');
      expect(relaunched.getState().sort).toBe('upcoming');
    });
  });
});

describe('another account on the same device (#100)', () => {
  const { sessionUser } = require('@/core/auth/session-user');
  const friendFilter = () => useTourFiltersStore.getState().friends.filters.ownerIds.size;

  afterEach(() => sessionUser.setState({ id: null }));

  it('should open on My tours without the previous account’s search and friend filter', () => {
    sessionUser.setState({ id: 'first' });
    useTourFiltersStore.getState().showFriendTours('a-friend-of-the-first');
    useTourFiltersStore.getState().setQuery('friends', 'Niesen');

    sessionUser.setState({ id: null });
    sessionUser.setState({ id: 'second' });

    expect(useTourFiltersStore.getState().tab).toBe('owned');
    expect(useTourFiltersStore.getState().friends.query).toBe('');
    expect(friendFilter()).toBe(0);
  });

  it('should keep the tab and the filters when the same account’s session is restored', () => {
    // A launch: nobody, then the stored session's user.
    sessionUser.setState({ id: 'first' });
    useTourFiltersStore.getState().showFriendTours('a-friend-of-the-first');

    sessionUser.setState({ id: 'first' });

    expect(useTourFiltersStore.getState().tab).toBe('friends');
    expect(friendFilter()).toBe(1);
  });
});
