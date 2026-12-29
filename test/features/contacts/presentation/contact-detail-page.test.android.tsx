import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import '@/core/i18n';
import { TooManyFriendRequestsError } from '@/core/exceptions';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import type { Contact } from '@/features/contacts/domain/entities/contact';
import { ContactDetailPage } from '@/features/contacts/presentation/contact-detail-page';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { useUserBlocksStore } from '@/features/friendships/presentation/stores/user-blocks-store';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), navigate: jest.fn(), back: jest.fn() },
  useNavigation: () => ({ setOptions: jest.fn() }),
}));

const ME = '00000000-0000-4000-8000-00000000000a';
const BEN = '00000000-0000-4000-8000-00000000000b';
const request = (fromUserId: string, toUserId: string) => ({
  id: '00000000-0000-4000-8000-000000000001',
  fromUserId,
  toUserId,
  status: 'pending',
  createdAt: '2026-12-29T10:00:00Z',
  respondedAt: null,
});
const sendRequest = jest.fn();
const accept = jest.fn(async () => {});

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ user: { id: ME, phone_confirmed_at: '2026-01-01' } as never });
  useContactsStore.setState({
    hasLoaded: true,
    contacts: [
      {
        id: 'c1',
        userId: ME,
        firstName: 'Ben',
        lastName: null,
        displayName: null,
        updatedAt: null,
        contactMethods: [
          {
            id: 'm1',
            methodType: 'phone',
            value: '+41791111111',
            label: null,
            isPrimary: true,
            isValid: true,
          },
        ],
      } as unknown as Contact,
    ],
  } as never);
  useFriendshipsStore.setState({
    friendUserIds: new Set(),
    userIdToPhoneMap: new Map(),
    incoming: [],
    outgoing: [],
    findUserByPhone: jest.fn(async () => BEN),
    sendRequest,
    accept,
  } as never);
  useUserBlocksStore.setState({
    blocks: [],
    blockedUserIds: new Set(),
    blockedPhones: new Set(),
    isBlockedBy: jest.fn(async () => false),
  } as never);
});

const open = async () => {
  await render(<ContactDetailPage id="c1" onGone={jest.fn()} />);
  await act(async () => {}); // the number's lookup answers
};

/**
 * "Save contact only" stood on the page of a contact that was saved already, and one tap on it hid
 * the friend request for that contact for good (owner, 2026-12-29, #100).
 */
describe('ContactDetailPage: a saved contact whose number has an account', () => {
  it('should offer the friend request and nothing that takes the offer away', async () => {
    await open();

    expect(screen.getByText('Send request')).toBeOnTheScreen();
    expect(screen.queryByText('Save contact only')).toBeNull();
  });

  it('should say a request is out instead of offering another', async () => {
    useFriendshipsStore.setState({ outgoing: [request(ME, BEN)] } as never);
    await open();

    expect(screen.getByText('Request sent')).toBeOnTheScreen();
    expect(screen.queryByText('Send request')).toBeNull();
  });

  it('should offer to accept when they asked first', async () => {
    useFriendshipsStore.setState({ incoming: [request(BEN, ME)] } as never);
    await open();
    await fireEvent.press(screen.getByText('Accept'));

    expect(accept).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000001');
    expect(sendRequest).not.toHaveBeenCalled();
  });
});

/** The page logged the refusal a second time, after the store: a red box in development (#100). */
describe('ContactDetailPage: a friend request that does not go out', () => {
  let alert: jest.SpyInstance;
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    alert.mockRestore();
    consoleError.mockRestore();
  });

  it('should say when the limit is reached, log no error, and keep offering the request', async () => {
    sendRequest.mockRejectedValue(new TooManyFriendRequestsError());
    await open();
    await fireEvent.press(screen.getByText('Send request'));

    expect(alert).toHaveBeenCalledWith(expect.stringMatching(/several requests/));
    expect(consoleError).not.toHaveBeenCalled();
    expect(screen.getByText('Send request')).toBeOnTheScreen();
  });

  it('should still log a failure nobody chose', async () => {
    sendRequest.mockRejectedValue(new Error('connection lost'));
    await open();
    await fireEvent.press(screen.getByText('Send request'));

    expect(alert).toHaveBeenCalledWith("Couldn't send — please try again.");
    expect(consoleError).toHaveBeenCalledWith(
      '[ContactDetail]',
      'Contact action failed',
      expect.any(Error),
    );
  });
});
