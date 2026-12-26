import { act, fireEvent, render, screen } from '@testing-library/react';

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
});
