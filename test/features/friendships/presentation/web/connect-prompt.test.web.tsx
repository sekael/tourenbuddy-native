import { act, fireEvent, render, screen } from '@testing-library/react';

import { TooManyFriendRequestsError } from '@/core/exceptions';
import '@/core/i18n';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { useUserBlocksStore } from '@/features/friendships/presentation/stores/user-blocks-store';
import { ConnectPrompt } from '@/features/friendships/presentation/web/connect-prompt.web';

const ME = '00000000-0000-4000-8000-0000000000ff';
const BEN = '00000000-0000-4000-8000-00000000000b';
const pending = {
  id: 'request-1',
  fromUserId: ME,
  toUserId: BEN,
  status: 'pending' as const,
  createdAt: '2026-12-01T10:00:00Z',
  respondedAt: null,
};

beforeEach(() => {
  useFriendshipsStore.setState({ incoming: [], outgoing: [] } as never);
  useUserBlocksStore.setState({
    blockedUserIds: new Set(),
    isBlockedBy: jest.fn(async () => false),
    isBlockedByCache: new Map(),
  } as never);
});

describe('ConnectPrompt (web)', () => {
  it('should show a request already sent as sent, with no second send offered', async () => {
    useFriendshipsStore.setState({ outgoing: [pending] } as never);
    render(<ConnectPrompt matchedUserId={BEN} />);

    expect(screen.getByText('Request sent')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send request' })).toBeNull();
  });

  it('should show the request as sent at once when it goes out', async () => {
    const sendRequest = jest.fn(async () => {
      useFriendshipsStore.setState({ outgoing: [pending] } as never);
      return pending;
    });
    useFriendshipsStore.setState({ sendRequest } as never);
    render(<ConnectPrompt matchedUserId={BEN} />);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send request' })));

    expect(sendRequest).toHaveBeenCalledWith(BEN);
    expect(screen.getByText('Request sent')).toBeTruthy();
  });

  it('should say why when the server refuses a further request to the same person', async () => {
    const sendRequest = jest.fn(async () => {
      throw new TooManyFriendRequestsError();
    });
    useFriendshipsStore.setState({ sendRequest } as never);
    render(<ConnectPrompt matchedUserId={BEN} />);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send request' })));

    expect(screen.getByText(/sent this person several requests/)).toBeTruthy();
    expect(screen.queryByText(/please try again/)).toBeNull();
  });

  it('should keep the general message for any other failure', async () => {
    const sendRequest = jest.fn(async () => {
      throw new Error('network');
    });
    useFriendshipsStore.setState({ sendRequest } as never);
    render(<ConnectPrompt matchedUserId={BEN} />);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send request' })));

    expect(screen.getByText(/please try again/)).toBeTruthy();
  });

  it('should never show what the server said when saving the contact fails', async () => {
    const server = 'duplicate key value violates unique constraint "contact_methods_pkey"';
    const beforeDismiss = jest.fn(async () => {
      throw new Error(server);
    });
    render(<ConnectPrompt matchedUserId={BEN} beforeDismiss={beforeDismiss} />);

    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Save contact only' })),
    );

    expect(screen.getByText('That didn’t work. Please try again.')).toBeTruthy();
    expect(screen.queryByText(/duplicate key|constraint/)).toBeNull();
  });
});
