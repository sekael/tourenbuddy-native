import { fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import type { InboxNotification } from '@/features/notifications/domain/entities/inbox-notification';
import { InboxItem } from '@/features/notifications/presentation/web/inbox-item.web';

// A desktop: tooltips on (jsdom matches no media query).
jest.mock('@/core/web/use-media-query.web', () => ({
  ...jest.requireActual('@/core/web/use-media-query.web'),
  useIsDesktop: () => true,
}));

const entry: InboxNotification = {
  id: 'n1',
  type: 'tour_reminders',
  action: 'upcoming',
  actorId: null,
  actorName: null,
  tourId: 't1',
  tourName: 'Bächistock',
  ref: {},
  occurrences: 1,
  readAt: null,
  createdAt: new Date().toISOString(),
};

function renderItem() {
  const onOpen = jest.fn();
  const onDelete = jest.fn();
  render(
    <ul>
      <InboxItem entry={entry} stale={null} onOpen={onOpen} onDelete={onDelete} />
    </ul>,
  );
  return { onOpen, onDelete, bin: screen.getByRole('button', { name: 'Delete' }) };
}

describe('InboxItem (web)', () => {
  it('should delete with the bin without opening the entry', () => {
    const { onOpen, onDelete, bin } = renderItem();
    fireEvent.click(bin);

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  // The browser's own tooltip drifted past the inbox panel onto the map.
  it('should name the bin in the app’s tooltip only, not the browser’s', () => {
    const { bin } = renderItem();

    expect(bin.hasAttribute('title')).toBe(false);
    expect(screen.getByRole('tooltip', { hidden: true }).textContent).toBe('Delete');
  });
});
