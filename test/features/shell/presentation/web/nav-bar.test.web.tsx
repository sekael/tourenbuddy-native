import { act, fireEvent, render, screen } from '@testing-library/react';
import { router } from 'expo-router';

import '@/core/i18n';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { badgeText, NavBar, navTask } from '@/features/shell/presentation/web/nav-bar.web';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn() },
  usePathname: () => '/map',
}));

beforeEach(() => {
  jest.clearAllMocks();
  navTask.setState({ active: false });
  useFriendshipsStore.setState({ incoming: [] });
});

describe('the web navigation (polish-web D4)', () => {
  it.each([
    [0, null],
    [-1, null],
    [3, '3'],
    [9, '9'],
    [10, '9+'],
  ])('should badge %s as %s', (count, text) => {
    expect(badgeText(count)).toBe(text);
  });

  it('should mark the place shown and switch places in place of the history entry', async () => {
    render(<NavBar />);

    expect(screen.getByRole('link', { name: 'Map' }).getAttribute('aria-current')).toBe('page');
    await act(async () => fireEvent.click(screen.getByRole('link', { name: 'Contacts' })));

    expect(router.replace).toHaveBeenCalledWith('/contacts');
  });

  it('should leave a modified click to the browser (new tab)', () => {
    render(<NavBar />);

    fireEvent.click(screen.getByRole('link', { name: 'Profile' }), { metaKey: true });

    expect(router.replace).not.toHaveBeenCalled();
  });

  it('should badge Contacts with the pending requests only, and say it to screen readers', () => {
    useFriendshipsStore.setState({
      incoming: [
        ...Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, status: 'pending' })),
        { id: 'done', status: 'accepted' },
      ] as never,
    });

    render(<NavBar />);

    expect(screen.getByRole('link', { name: /^Contacts\s*, 9\+$/ })).toBeTruthy();
  });

  it('should get out of the way on a phone while the map is in a task', () => {
    navTask.setState({ active: true });

    render(<NavBar />);

    const nav = screen.getByRole('navigation', { hidden: true });
    expect(nav.hasAttribute('inert')).toBe(true);
    expect(document.documentElement.classList.contains('has-nav-bar')).toBe(false);
  });
});
