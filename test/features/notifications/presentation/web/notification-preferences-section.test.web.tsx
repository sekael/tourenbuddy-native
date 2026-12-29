import { act, fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import { useNotificationsStore } from '@/features/notifications/presentation/stores/notifications-store';
import { NotificationPreferencesSection } from '@/features/notifications/presentation/web/notification-preferences-section.web';

const refused = () =>
  Promise.reject(new Error('new row violates row-level security policy for table "user_profile"'));

beforeEach(() => {
  useNotificationsStore.setState({
    prefs: { notifEmailEnabled: true, notifMutedTypes: [] },
    loadPrefs: jest.fn(async () => {}),
  } as never);
});

// #100: a refused switch was an uncaught error: nothing on the screen, or the server's text.
describe('NotificationPreferencesSection (web) when the server refuses a switch', () => {
  it.each([
    ['the email switch', 'setEmailEnabled', 'Email notifications'],
    ['a notification type', 'setTypeMuted', 'Friend requests'],
  ])('should say %s was not saved, in the app’s words', async (_what, action, label) => {
    const save = jest.fn(refused);
    useNotificationsStore.setState({ [action]: save } as never);
    render(<NotificationPreferencesSection />);

    await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: label })));

    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain('That didn’t work. Please try again.');
    expect(screen.queryByText(/row-level security/)).toBeNull();
  });

  it('should say nothing when the switch is saved', async () => {
    useNotificationsStore.setState({ setEmailEnabled: jest.fn(async () => {}) } as never);
    render(<NotificationPreferencesSection />);

    await act(async () =>
      fireEvent.click(screen.getByRole('checkbox', { name: 'Email notifications' })),
    );

    expect(screen.queryByRole('alert')).toBeNull();
  });
});
