import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, Keyboard, type AlertButton } from 'react-native';

import { sessionTrust } from '@/core/auth/session-trust';
import { env } from '@/core/env';
import '@/core/i18n';
import { Page, Screen } from '@/core/adaptive/screen';
import { connectivity } from '@/core/offline/online';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import { useCalendarFeedStore } from '@/features/calendar/presentation/stores/calendar-feed-store';
import { NotificationSettingsPage } from '@/features/notifications/presentation/notification-settings-page';
import { useNotificationsStore } from '@/features/notifications/presentation/stores/notifications-store';
import {
  DeleteAccountPage,
  EditProfilePage,
  ProfilePage,
} from '@/features/user/presentation/profile-pages';
import { useUserProfileStore } from '@/features/user/presentation/stores/user-profile-store';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const deleteAccount = jest.fn<Promise<boolean>, []>();
const signOut = jest.fn(async () => {});
let alert: jest.SpyInstance;

/** The buttons of the alert titled `title`, the last one shown. */
const buttons = (title: string) =>
  (alert.mock.calls.filter((c) => c[0] === title).at(-1)?.[2] ?? []) as AlertButton[];

beforeEach(() => {
  jest.clearAllMocks();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  connectivity.setState({ online: true });
  sessionTrust.setState({ unverified: false });
  env.EXPO_PUBLIC_NOTIFY_HOOK_URL = 'https://worker.example';
  useAuthStore.setState({ user: { id: 'u1', email: 'anna@example.com' } as never, signOut });
  useUserProfileStore.setState({ profile: null, deleteAccount });
  useNotificationsStore.setState({ removeThisDevice: jest.fn(async () => {}) });
  useCalendarFeedStore.setState({ feeds: [], loadFeeds: jest.fn(async () => {}) });
});

describe('ProfilePage: deleting the account', () => {
  it('should open the deletion page, deleting nothing yet', async () => {
    const onPush = jest.fn();
    await render(<ProfilePage onPush={onPush} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Delete account' }));

    expect(onPush).toHaveBeenCalledWith('delete');
    expect(alert).not.toHaveBeenCalled();
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it('should ask to connect first when offline, without opening the page', async () => {
    connectivity.setState({ online: false });
    const onPush = jest.fn();
    await render(<ProfilePage onPush={onPush} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Delete account' }));

    expect(alert).toHaveBeenCalledWith(expect.stringMatching(/offline/));
    expect(onPush).not.toHaveBeenCalled();
  });

  it('should say where to ask when this build has no way to delete', async () => {
    env.EXPO_PUBLIC_NOTIFY_HOOK_URL = undefined;
    const onPush = jest.fn();
    await render(<ProfilePage onPush={onPush} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Delete account' }));

    expect(alert).toHaveBeenCalledWith(expect.stringMatching(/feedback@tourenbuddy\.ch/));
    expect(onPush).not.toHaveBeenCalled();
  });
});

describe('DeleteAccountPage (#89)', () => {
  const finalButton = () => screen.getByRole('button', { name: 'Delete for good' });

  async function typePhrase(text: string) {
    await fireEvent.changeText(screen.getByLabelText('Confirmation'), text);
  }

  async function confirmDelete() {
    await render(<DeleteAccountPage />);
    await typePhrase('delete ');
    await fireEvent.press(finalButton());
    await buttons('Delete your account?').find((b) => b.style === 'destructive')!.onPress!();
  }

  it('should keep the button shut until the phrase is typed, then still ask once more', async () => {
    await render(<DeleteAccountPage />);
    expect(finalButton()).toBeDisabled();

    await typePhrase('DELET');
    expect(finalButton()).toBeDisabled();
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    await typePhrase('DELETE');
    expect(finalButton()).toBeEnabled();
    // The keyboard no longer covers the button the phrase unlocked.
    expect(dismiss).toHaveBeenCalled();

    await fireEvent.press(finalButton());
    expect(buttons('Delete your account?').map((b) => b.style)).toEqual(['cancel', 'destructive']);
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it('should delete nothing when the last window is cancelled', async () => {
    await render(<DeleteAccountPage />);
    await typePhrase('DELETE');
    await fireEvent.press(finalButton());

    buttons('Delete your account?')
      .find((b) => b.style === 'cancel')
      ?.onPress?.();

    expect(deleteAccount).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('should stay signed in after a failure and try again on request', async () => {
    deleteAccount.mockResolvedValue(false);
    await confirmDelete();

    await waitFor(() =>
      expect(buttons('Your account could not be deleted. Please try again.')).not.toEqual([]),
    );
    expect(signOut).not.toHaveBeenCalled();
    deleteAccount.mockResolvedValue(true);
    await buttons('Your account could not be deleted. Please try again.').find(
      (b) => b.text === 'Try again',
    )!.onPress!();
    await waitFor(() => expect(signOut).toHaveBeenCalled());
    expect(deleteAccount).toHaveBeenCalledTimes(2);
  });

  it('should sign out and say so once the account is gone', async () => {
    deleteAccount.mockResolvedValue(true);
    await confirmDelete();

    await waitFor(() =>
      expect(alert).toHaveBeenLastCalledWith(expect.stringMatching(/account is deleted/)),
    );
    expect(signOut).toHaveBeenCalled();
  });
});

describe('NotificationSettingsPage', () => {
  it('should show the kinds off and waiting while push and email are both off', async () => {
    useNotificationsStore.setState({
      pushEnabled: false,
      permission: 'granted',
      prefs: { notifEmailEnabled: false, notifMutedTypes: [] } as never,
    });
    await render(<NotificationSettingsPage />);

    const kind = screen.getByLabelText('Friend requests');
    expect(kind).toBeDisabled();
    expect(kind.props.on).toBe(false);
  });
});

describe('ProfilePage: pace', () => {
  it('should take a typed pace with a comma, to a tenth within the range, and ignore a non-number', async () => {
    const updateProfile = jest.fn(async () => {});
    useUserProfileStore.setState({
      profile: { id: 'u1', pace: 1, updatedAt: null, recommendationLimits: null } as never,
      updateProfile,
    });
    await render(<ProfilePage onPush={jest.fn()} />);
    const type = async (text: string) => {
      await fireEvent.press(screen.getByRole('button', { name: 'Pace: 1.0×' }));
      const field = screen.getByDisplayValue('1.0');
      await fireEvent.changeText(field, text);
      await fireEvent(field, 'submitEditing');
    };

    await type('1,26');
    expect(updateProfile).toHaveBeenLastCalledWith({ pace: 1.3 });
    await type('9×');
    expect(updateProfile).toHaveBeenLastCalledWith({ pace: 1.5 });
    updateProfile.mockClear();
    await type('fast');
    expect(updateProfile).not.toHaveBeenCalled();
  });
});

// Review round 10 (Android): back on the profile form dropped typed names without a question,
// while the tour and contact forms ask.
describe('EditProfilePage: back with typed names', () => {
  const profile = { id: 'u1', firstName: 'Anna', lastName: 'Muster' } as never;
  const open = (onDone: () => void) =>
    render(
      <Screen
        path={['edit']}
        renderPage={() => <EditProfilePage onDone={onDone} onPush={jest.fn()} />}
      >
        <Page title="Profile" />
      </Screen>,
    );

  it('should ask before leaving, and leave only on Discard', async () => {
    useUserProfileStore.setState({ profile });
    const onDone = jest.fn();
    await open(onDone);

    await fireEvent.changeText(screen.getByDisplayValue('Anna'), 'Annina');
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));

    expect(onDone).not.toHaveBeenCalled();
    const [keep, discard] = buttons('Discard your changes?');
    expect(keep!.text).toBe('Keep editing');
    discard!.onPress!();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('should leave at once when nothing was typed', async () => {
    useUserProfileStore.setState({ profile });
    const onDone = jest.fn();
    await open(onDone);

    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));

    expect(alert).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
