import { act, fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import { useAvailabilityStore } from '@/features/calendar/presentation/stores/availability-store';
import { useCalendarFeedStore } from '@/features/calendar/presentation/stores/calendar-feed-store';
import { CalendarPage } from '@/features/calendar/presentation/web/calendar-page.web';

import { signIn } from '../../../../support/auth';

beforeEach(() => {
  signIn();
  // jsdom has no `scrollIntoView` (the month list scrolls to today), and the feeds are not under test.
  Element.prototype.scrollIntoView = jest.fn();
  useCalendarFeedStore.setState({ loadFeeds: jest.fn(async () => {}) } as never);
  useAvailabilityStore.setState({ editing: true, saving: false, start: jest.fn() } as never);
});

// #100: the apps said so, the web panel stayed open without a word.
describe('CalendarPage (web) saving free days', () => {
  it('should say that the days could not be saved when the save fails', async () => {
    const save = jest.fn(async () => false);
    useAvailabilityStore.setState({ save } as never);
    render(<CalendarPage />);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })));

    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain(
      "Couldn't save your availability. Try again.",
    );
  });

  it('should say nothing when the days are saved', async () => {
    useAvailabilityStore.setState({ save: jest.fn(async () => true) } as never);
    render(<CalendarPage />);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })));

    expect(screen.queryByRole('alert')).toBeNull();
  });
});
