import { act, fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import type { InboxNotification } from '@/features/notifications/domain/entities/inbox-notification';
import { useInboxStore } from '@/features/notifications/presentation/stores/inbox-store';
import { InboxOverlay } from '@/features/notifications/presentation/web/inbox-overlay.web';

// The sheet around the inbox is not under test (it measures itself with ResizeObserver, absent here).
jest.mock('@/core/web/bottom-sheet.web', () => ({
  BottomSheet: ({ children }: { children: unknown }) => children,
}));

const entry = (id: string, tourName: string): InboxNotification => ({
  id,
  type: 'tour_reminders',
  action: 'upcoming',
  actorId: null,
  actorName: null,
  tourId: `t-${id}`,
  tourName,
  ref: {},
  occurrences: 1,
  readAt: new Date().toISOString(),
  createdAt: new Date().toISOString(),
});

function renderInbox(entries: InboxNotification[]) {
  useInboxStore.setState({
    entries,
    hasMore: false,
    isLoading: false,
    loadFailed: false,
    remove: async (id: string) =>
      useInboxStore.setState({
        entries: useInboxStore.getState().entries.filter((e) => e.id !== id),
      }),
  });
  render(<InboxOverlay onClose={jest.fn()} onOpen={jest.fn()} onOpenSettings={jest.fn()} />);
}

async function deleteWithKeyboard(index: number) {
  const bin = screen.getAllByRole('button', { name: 'Delete' })[index]!;
  bin.focus();
  await act(async () => fireEvent.click(bin));
}

const rows = () => screen.getAllByTestId('inbox-item');

// A keyboard delete kept no focus: the next Tab started from the top of the page.
describe('InboxOverlay (web): focus after deleting an entry', () => {
  it('should move focus to the entry that takes the deleted one’s place', async () => {
    renderInbox([entry('a', 'Niesen'), entry('b', 'Pilatus'), entry('c', 'Rigi')]);
    await deleteWithKeyboard(1);

    expect(rows()).toHaveLength(2);
    expect(document.activeElement).toBe(rows()[1]);
    expect(rows()[1]!.textContent).toContain('Rigi');
  });

  it('should move focus to the entry above when the last one is deleted', async () => {
    renderInbox([entry('a', 'Niesen'), entry('b', 'Pilatus')]);
    await deleteWithKeyboard(1);

    expect(document.activeElement).toBe(rows()[0]);
  });

  it('should move focus to the empty inbox’s message when its only entry is deleted', async () => {
    renderInbox([entry('a', 'Niesen')]);
    await deleteWithKeyboard(0);

    expect(document.activeElement).toBe(screen.getByTestId('inbox-empty'));
  });

  it('should leave focus alone when the bin was not focused (a click without focus)', async () => {
    renderInbox([entry('a', 'Niesen'), entry('b', 'Pilatus')]);
    await act(async () => fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]!));

    expect(rows()).toHaveLength(1);
    expect(document.activeElement).toBe(document.body);
  });
});
