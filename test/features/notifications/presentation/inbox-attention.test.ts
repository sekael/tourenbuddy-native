import { act, renderHook } from '@testing-library/react-native';

import type { InboxNotification } from '@/features/notifications/domain/entities/inbox-notification';
import { useInboxAttention } from '@/features/notifications/presentation/inbox-sheet';
import { useInboxStore } from '@/features/notifications/presentation/stores/inbox-store';
import type { Tour } from '@/features/tours/domain/entities/tour';
import { useToursStore } from '@/features/tours/presentation/stores/tours-store';

const entry = (over: Partial<InboxNotification>): InboxNotification => ({
  id: 'n1',
  type: 'release_notes',
  action: 'published',
  actorId: null,
  actorName: null,
  tourId: null,
  tourName: null,
  ref: {},
  occurrences: 1,
  readAt: null,
  createdAt: '2026-12-23T08:00:00Z',
  ...over,
});

// One unread release note, and one unread friend request that was answered elsewhere: stale once
// the friends have loaded.
const entries = [
  entry({ id: 'note' }),
  entry({ id: 'request', type: 'friend_requests', action: 'received', ref: { request_id: 'r1' } }),
];
const allReady = { friends: true, tours: true, batches: true, links: true };

describe('useInboxAttention', () => {
  afterEach(async () => {
    await act(async () => {
      useInboxStore.setState({
        entries: [],
        ready: { ...allReady, friends: false },
        settled: false,
      });
    });
  });

  it('should count nothing until the sources of staleness have settled', async () => {
    // Counted at once, the badge read 2 and then 1 as the friends arrived (#100).
    useInboxStore.setState({ entries, settled: false });

    const { result, unmount } = await renderHook(() => useInboxAttention());

    expect(result.current).toBe(0);
    await unmount();
  });

  it('should count once, without the answered request, when they have settled', async () => {
    useInboxStore.setState({ entries, ready: allReady, settled: true });

    const { result, unmount } = await renderHook(() => useInboxAttention());

    expect(result.current).toBe(1);
    await unmount();
  });

  it('should count every unread entry when a source never loaded and the wait ran out', async () => {
    // Offline or a failed request: nothing is stale until its source has loaded once.
    useInboxStore.setState({
      entries,
      ready: { friends: false, tours: false, batches: false, links: false },
      settled: true,
    });

    const { result, unmount } = await renderHook(() => useInboxAttention());

    expect(result.current).toBe(2);
    await unmount();
  });

  it('should not count out an entry about a friend’s tour while only the own tours are in', async () => {
    // Own tours arrive first. Judged then, the entry was "gone" and the badge read 5, then 6 when
    // the friends' tours came (#100).
    const shared = entry({
      id: 'shared',
      type: 'tour_updates',
      action: 'updated',
      tourId: 't-friend',
    });
    const own = { id: 't-own' } as Tour;
    const friends = { id: 't-friend', isPartner: true } as Tour;
    useInboxStore.setState({
      entries: [shared],
      ready: { ...allReady, tours: false },
      settled: true,
    });
    useToursStore.setState({ tours: [own], friendTours: [], friendToursLoaded: false });

    const { result, unmount } = await renderHook(() => useInboxAttention());
    expect(result.current).toBe(1);

    await act(async () => {
      useToursStore.setState({ friendTours: [friends], friendToursLoaded: true });
    });
    expect(result.current).toBe(1);

    // Loaded, and the tour is not among them: now it is gone.
    await act(async () => {
      useToursStore.setState({ friendTours: [] });
    });
    expect(result.current).toBe(0);
    await unmount();
    useToursStore.setState({ tours: [], friendTours: [], friendToursLoaded: false });
  });
});
