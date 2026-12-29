import { act, fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import { handOver } from '@/core/drafts/drafts';
import type { Contact } from '@/features/contacts/domain/entities/contact';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { useUserBlocksStore } from '@/features/friendships/presentation/stores/user-blocks-store';
import { ContactDetailActions } from '@/features/contacts/presentation/web/contact-detail-actions.web';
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
// A contact's page (not its edit) shows these: whether they ever showed is what is under test.
jest.mock('@/features/contacts/presentation/web/contact-detail-actions.web', () => ({
  ContactDetailActions: jest.fn(() => null),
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

// A contact's edit left by a reload (#40).
describe('ContactsListSheet (web) after a reload', () => {
  afterEach(() => handOver(null));

  it('should open the contact as the edit it was left in, never as its page first', async () => {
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
    handOver({
      kind: 'contact-edit',
      userId: 'user-1',
      savedAt: 0,
      value: { contactId: 'c1', firstName: 'Lea', lastName: '', displayName: '', methods: {} },
    });
    render(
      <ContactsListSheet
        initialContactId="c1"
        onClose={jest.fn()}
        onOpenFriendRequests={jest.fn()}
        onShowFriendTours={jest.fn()}
      />,
    );

    await act(() => jest.advanceTimersByTimeAsync(1000)); // the list leaves first

    expect(screen.getByDisplayValue('Lea')).toBeTruthy();
    expect(screen.getByText('Unsaved changes restored')).toBeTruthy();
    expect(ContactDetailActions).not.toHaveBeenCalled();
  });
});

// Adding a number already on a contact, when the number belongs to a TourenBuddy account that is
// not yet a friend: the request goes out from that contact, the new form is dropped.
describe('ContactsListSheet (web) adding a number already on a contact', () => {
  const BEN = '00000000-0000-4000-8000-00000000000b';
  const LENA_PHONE = '+41 79 111 22 33';
  const LENA_E164 = '+41791112233';
  const pending = {
    id: 'request-1',
    fromUserId: 'user-1',
    toUserId: BEN,
    status: 'pending' as const,
    createdAt: '2026-12-01T10:00:00Z',
    respondedAt: null,
  };
  const sendRequest = jest.fn();
  const addContact = jest.fn();

  beforeEach(() => {
    // A verified caller, so the phone lookup runs.
    useAuthStore.setState({ user: { phone_confirmed_at: '2026-12-01' } as never });
    useContactsStore.setState({
      contacts: [
        {
          id: 'c1',
          userId: 'user-1',
          firstName: 'Lena',
          lastName: null,
          displayName: null,
          updatedAt: null,
          contactMethods: [{ id: 'm1', methodType: 'phone', value: LENA_E164, label: null }],
        } as unknown as Contact,
      ],
      addContact,
    } as never);
    useFriendshipsStore.setState({
      friendUserIds: new Set(),
      incoming: [],
      outgoing: [],
      findUserByPhone: jest.fn(async () => BEN),
      findUsersByPhones: jest.fn(async () => [{ phone: LENA_E164, userId: BEN }]),
      sendRequest,
    } as never);
    useUserBlocksStore.setState({
      blockedUserIds: new Set(),
      isBlockedBy: jest.fn(async () => false),
      isBlockedByCache: new Map(),
    } as never);
  });

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  /** Opens the add form, types a new contact with the given number, lets the lookup answer. */
  async function typeNewContact(phone: string) {
    sheet(null);
    fireEvent.click(screen.getByTestId('add-contact-btn'));
    fireEvent.change(screen.getByPlaceholderText('First name'), { target: { value: 'Anna' } });
    fireEvent.change(screen.getByPlaceholderText('+41 79 012 34 56 (optional)'), {
      target: { value: phone },
    });
    await act(() => jest.advanceTimersByTimeAsync(500)); // the lookup is debounced
  }

  it('should send the request once from the existing contact, save nothing and open that contact', async () => {
    sendRequest.mockImplementation(async () => {
      useFriendshipsStore.setState({ outgoing: [pending] } as never);
      return pending;
    });
    await typeNewContact(LENA_PHONE);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send request' })));

    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(sendRequest).toHaveBeenCalledWith(BEN);
    expect(addContact).not.toHaveBeenCalled();
    expect(screen.queryByDisplayValue('Anna')).toBeNull();
    expect(screen.getByText('Request sent')).toBeTruthy();
  });

  it('should keep the form as typed and show the failure when the request does not go out', async () => {
    sendRequest.mockRejectedValue(new Error('offline'));
    await typeNewContact(LENA_PHONE);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send request' })));

    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(addContact).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Anna')).toBeTruthy();
    expect(screen.getByDisplayValue(LENA_PHONE)).toBeTruthy();
    expect(screen.getByText("Couldn't send — please try again.")).toBeTruthy();
    expect(screen.queryByText('Request sent')).toBeNull();
  });

  // #100 (C13): the server's wording names tables and rules.
  it('should say a refused save in the app’s words, never the server’s, and keep the form', async () => {
    addContact.mockRejectedValue(
      new Error('new row violates row-level security policy for table "contacts"'),
    );
    await typeNewContact('+41 79 222 33 44');

    await act(async () => fireEvent.submit(document.getElementById('contact-add-form')!));

    expect(addContact).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Failed to add contact')).toBeTruthy();
    expect(screen.queryByText(/row-level security/)).toBeNull();
    expect(screen.getByDisplayValue('Anna')).toBeTruthy();
  });

  it('should show the duplicate dialog, and send nothing, on a plain save', async () => {
    await typeNewContact(LENA_PHONE);

    await act(async () => fireEvent.submit(document.getElementById('contact-add-form')!));

    expect(sendRequest).not.toHaveBeenCalled();
    expect(addContact).not.toHaveBeenCalled();
    expect(screen.getByText('Contact already exists')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit existing' })).toBeTruthy();
  });
});

// "Save contact only" showed while editing a saved contact, and one tap hid the friend request for
// that contact for good, on every later visit (owner, 2026-12-29, #100).
describe('ContactsListSheet (web) a saved contact whose number has an account', () => {
  const BEN = '00000000-0000-4000-8000-00000000000b';

  beforeEach(() => {
    localStorage.setItem('tb_dismissed_connect_user-1', JSON.stringify(['c1']));
    useAuthStore.setState({ user: { id: 'user-1', phone_confirmed_at: '2026-12-01' } as never });
    useContactsStore.setState({
      contacts: [
        {
          id: 'c1',
          userId: 'user-1',
          firstName: 'Lena',
          lastName: null,
          displayName: null,
          updatedAt: null,
          contactMethods: [{ id: 'm1', methodType: 'phone', value: '+41791112233', label: null }],
        } as unknown as Contact,
      ],
    });
    useFriendshipsStore.setState({
      friendUserIds: new Set(),
      incoming: [],
      outgoing: [],
      findUsersByPhones: jest.fn(async () => [{ phone: '+41791112233', userId: BEN }]),
    } as never);
    useUserBlocksStore.setState({
      blockedUserIds: new Set(),
      isBlockedBy: jest.fn(async () => false),
      isBlockedByCache: new Map(),
    } as never);
  });
  afterEach(() => {
    handOver(null);
    localStorage.clear();
  });

  async function openContact() {
    render(
      <ContactsListSheet
        initialContactId="c1"
        onClose={jest.fn()}
        onOpenFriendRequests={jest.fn()}
        onShowFriendTours={jest.fn()}
      />,
    );
    await act(() => jest.advanceTimersByTimeAsync(1000)); // the list leaves first
  }

  it('should offer the request on its page, also where an older version stored "never again"', async () => {
    await openContact();

    expect(screen.getByRole('button', { name: 'Send request' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save contact only' })).toBeNull();
  });

  it('should offer the request, and no "Save contact only", while editing', async () => {
    handOver({
      kind: 'contact-edit',
      userId: 'user-1',
      savedAt: 0,
      value: { contactId: 'c1', firstName: 'Lea', lastName: '', displayName: '', methods: {} },
    });
    await openContact();

    expect(screen.getByDisplayValue('Lea')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save contact only' })).toBeNull();
  });
});
