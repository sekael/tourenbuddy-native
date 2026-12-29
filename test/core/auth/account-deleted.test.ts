import { act, renderHook } from '@testing-library/react-native';

import {
  clearAccountDeleted,
  markAccountDeleted,
  useAccountDeletedNotice,
} from '@/core/auth/account-deleted';

describe('account-deleted notice', () => {
  beforeEach(clearAccountDeleted);

  it('should not show the notice when no account was deleted in this session', async () => {
    const { result } = await renderHook(() => useAccountDeletedNotice());

    expect(result.current).toBe(false);
  });

  it('should show the notice when the deletion is marked after the start page is up', async () => {
    // The server ends the session first: the start page mounts before the app marks the deletion.
    const { result } = await renderHook(() => useAccountDeletedNotice());

    await act(async () => markAccountDeleted());

    expect(result.current).toBe(true);
  });

  it('should keep the notice over a remount and drop it once the user moved on', async () => {
    markAccountDeleted();
    const first = await renderHook(() => useAccountDeletedNotice());
    await first.unmount();

    const second = await renderHook(() => useAccountDeletedNotice());
    expect(second.result.current).toBe(true);

    await act(async () => clearAccountDeleted());
    expect(second.result.current).toBe(false);
  });
});
