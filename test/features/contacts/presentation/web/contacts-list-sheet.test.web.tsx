import { render, screen } from '@testing-library/react';

import '@/core/i18n';
import type { Contact } from '@/features/contacts/domain/entities/contact';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { ContactsListSheet } from '@/features/contacts/presentation/web/contacts-list-sheet.web';

import { signIn } from '../../../../support/auth';

// The sheet and drawer around the list are not under test (they measure themselves with
// ResizeObserver, absent here).
jest.mock('@/core/web/bottom-sheet.web', () => ({
  BottomSheet: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/core/web/side-drawer.web', () => ({
  SideDrawer: ({ children }: { children: unknown }) => children,
}));

const demo = [{ id: 'demo-contact-1', name: 'Alex Example', phone: '+41 79 123 45 67' }];
const sheet = (demoContacts: typeof demo | null) =>
  render(
    <ContactsListSheet
      demoContacts={demoContacts}
      onClose={jest.fn()}
      onOpenFriendRequests={jest.fn()}
      onShowFriendTours={jest.fn()}
    />,
  );

beforeEach(() => {
  signIn();
  useContactsStore.setState({ contacts: [], isLoading: false });
});

// The app tour's examples (#38).
describe('ContactsListSheet (web) during the app tour', () => {
  it('should show the examples in an empty list, framed with the add button for the spotlight', () => {
    const { container } = sheet(demo);

    expect(screen.getByText('Alex Example')).toBeTruthy();
    expect(screen.queryByText('No contacts yet.')).toBeNull();
    const anchor = container.querySelector('[data-tour="add-contact"]')!;
    expect(anchor.contains(screen.getByText('Alex Example'))).toBe(true);
    expect(anchor.contains(screen.getByTestId('add-contact-btn'))).toBe(true);
  });

  it('should show no examples when the tour is not running', () => {
    const { container } = sheet(null);

    expect(screen.queryByText('Alex Example')).toBeNull();
    expect(screen.getByText('No contacts yet.')).toBeTruthy();
    expect(container.querySelector('[data-tour="add-contact"]')).toBe(
      screen.getByTestId('add-contact-btn'),
    );
  });

  it('should show the user’s own contacts instead of the examples', () => {
    useContactsStore.setState({
      contacts: [
        {
          id: 'c1',
          userId: 'user-1',
          firstName: 'Lena',
          lastName: null,
          displayName: null,
          updatedAt: null,
          contactMethods: [],
        } as Contact,
      ],
    });
    sheet(demo);

    expect(screen.getByText('Lena')).toBeTruthy();
    expect(screen.queryByText('Alex Example')).toBeNull();
  });
});
