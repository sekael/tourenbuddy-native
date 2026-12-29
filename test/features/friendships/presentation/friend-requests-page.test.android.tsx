import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import '@/core/i18n';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import type { Contact } from '@/features/contacts/domain/entities/contact';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { FriendRequestsPage } from '@/features/friendships/presentation/friend-requests-page';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { useUserBlocksStore } from '@/features/friendships/presentation/stores/user-blocks-store';

const ANNA = '00000000-0000-4000-8000-00000000000a';
const BEN = '00000000-0000-4000-8000-00000000000b';
const ME = '00000000-0000-4000-8000-0000000000ff';
const HOUR = 3600_000;

const request = (id: string, from: string) => ({
  id,
  fromUserId: from,
  toUserId: ME,
  status: 'pending' as const,
  createdAt: '2026-11-15T10:00:00Z',
  respondedAt: null,
});

let finishDeny: () => void = () => {};
const deny = jest.fn(() => new Promise<void>((resolve) => (finishDeny = resolve)));

beforeEach(() => {
  deny.mockClear();
  useAuthStore.setState({ user: { id: ME, phone_confirmed_at: '2026-01-01' } as never });
  useFriendshipsStore.setState({
    incoming: [request('00000000-0000-4000-8000-000000000001', ANNA)],
    outgoing: [],
    userIdToPhoneMap: new Map([
      [ANNA, '+41790000201'],
      [BEN, '+41790000202'],
    ]),
    userIdToNamesMap: new Map(),
    deny,
    fetchAll: jest.fn(async () => {}),
    findPhonesByUserIds: jest.fn(async () => {}),
    getNamesByUserIds: jest.fn(async () => {}),
  } as never);
  useUserBlocksStore.setState({
    blocks: [],
    blockedUserIds: new Set(),
    blockedUserInfo: new Map(),
    fetchBlocks: jest.fn(async () => {}),
  } as never);
  useContactsStore.setState({ contacts: [] } as never);
});

describe('FriendRequestsPage', () => {
  it('should answer a request once when Deny is tapped twice', async () => {
    await render(<FriendRequestsPage onVerifyPhone={jest.fn()} />);

    await fireEvent.press(screen.getByText('Deny'));
    await fireEvent.press(screen.getByText('Deny'));
    await act(async () => finishDeny());

    expect(deny).toHaveBeenCalledTimes(1);
  });

  it('should name the sender in the accept confirmation, not only in the list', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    useFriendshipsStore.setState({
      userIdToNamesMap: new Map([[ANNA, { firstName: 'Anna', lastName: 'Muster' }]]),
    } as never);
    await render(<FriendRequestsPage onVerifyPhone={jest.fn()} />);

    await fireEvent.press(screen.getByText('Accept'));

    expect(alert.mock.calls[0][0]).toBe('Accept the friend request from Anna Muster?');
    alert.mockRestore();
  });

  it('should say the friendship exists after an accept, naming the friend', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const accept = jest.fn(async () => {});
    useFriendshipsStore.setState({
      accept,
      userIdToNamesMap: new Map([[ANNA, { firstName: 'Anna', lastName: 'Muster' }]]),
    } as never);
    useContactsStore.setState({ addContact: jest.fn(async () => {}) } as never);
    await render(<FriendRequestsPage onVerifyPhone={jest.fn()} />);

    await fireEvent.press(screen.getByText('Accept'));
    const confirm = alert.mock.calls[0]![2] as AlertButton[];
    await act(async () => confirm.find((b) => b.text === 'Accept')!.onPress!());

    expect(accept).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls.at(-1)![0]).toBe('You and Anna Muster are now friends.');
    alert.mockRestore();
  });

  it('should not say the friendship exists when the accept fails', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const accept = jest.fn(async () => {
      throw new Error('offline');
    });
    useFriendshipsStore.setState({ accept } as never);
    await render(<FriendRequestsPage onVerifyPhone={jest.fn()} />);

    await fireEvent.press(screen.getByText('Accept'));
    const confirm = alert.mock.calls[0]![2] as AlertButton[];
    await act(async () => confirm.find((b) => b.text === 'Accept')!.onPress!());

    expect(alert.mock.calls.at(-1)![0]).toBe("Couldn't send — please try again.");
    expect(alert.mock.calls.some((c) => String(c[0]).includes('friends'))).toBe(false);
    alert.mockRestore();
  });

  it('should offer no block for a sender the user already blocks', async () => {
    useUserBlocksStore.setState({ blockedUserIds: new Set([ANNA]) } as never);
    await render(<FriendRequestsPage onVerifyPhone={jest.fn()} />);

    expect(screen.getByText('Accept')).toBeOnTheScreen();
    expect(screen.queryByText('Block')).toBeNull();
  });

  it("should name a blocked user by the user's own contact, and offer the unblock only after 48 hours", async () => {
    const block = (id: string, hoursAgo: number) => ({
      blockerUserId: ME,
      blockedUserId: id,
      firstBlockedAt: new Date(Date.now() - hoursAgo * HOUR).toISOString(),
      lastBlockedAt: new Date(Date.now() - hoursAgo * HOUR).toISOString(),
      unblockedAt: null,
    });
    useUserBlocksStore.setState({
      blocks: [block(ANNA, 1), block(BEN, 72)],
      blockedUserIds: new Set([ANNA, BEN]),
      blockedUserInfo: new Map([
        [ANNA, { firstName: 'Given', lastName: 'Name', phone: '+41790000201' }],
        [BEN, { firstName: null, lastName: null, phone: '+41790000202' }],
      ]),
    } as never);
    useContactsStore.setState({
      contacts: [
        {
          id: 'c1',
          firstName: 'Anna',
          lastName: 'Local',
          contactMethods: [
            { id: 'm1', methodType: 'phone', value: '+41790000201', isPrimary: true },
          ],
        } as unknown as Contact,
      ],
    } as never);
    useFriendshipsStore.setState({ incoming: [] } as never);
    await render(<FriendRequestsPage onVerifyPhone={jest.fn()} />);

    expect(screen.getByText('Anna Local')).toBeOnTheScreen();
    expect(screen.queryByText('Given Name')).toBeNull();
    // Within the cooldown a tap offers nothing; after it, the unblock.
    await fireEvent.press(screen.getByText('Anna Local'));
    expect(screen.queryByText('Unblock')).toBeNull();
    await fireEvent.press(screen.getByText('+41 79 000 02 02'));
    expect(screen.getByText('Unblock')).toBeOnTheScreen();
  });
});
