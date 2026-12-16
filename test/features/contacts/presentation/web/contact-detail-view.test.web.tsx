import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';

import '@/core/i18n';
import { sessionUser } from '@/core/auth/session-user';
import {
  handOver,
  resetDrafts,
  storeOpenDrafts,
  takeKeptDraft,
  type KeptDraft,
} from '@/core/drafts/drafts';
import { DuplicateContactMethodError } from '@/core/exceptions';
import type { Contact } from '@/features/contacts/domain/entities/contact';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import {
  ContactDetailView,
  type DetailMode,
} from '@/features/contacts/presentation/web/contact-detail-view.web';

const contact = {
  id: 'c1',
  userId: 'anna',
  firstName: 'Lena',
  lastName: null,
  displayName: null,
  updatedAt: null,
  contactMethods: [
    {
      id: 'm1',
      contactId: 'c1',
      methodType: 'phone',
      value: '+41790001122',
      label: null,
      isPrimary: true,
      isValid: true,
    },
  ],
} as Contact;

function View({ start = 'view' as DetailMode }) {
  const [mode, setMode] = useState<DetailMode>(start);
  return (
    <ContactDetailView
      contact={contact}
      mode={mode}
      onModeChange={setMode}
      onEditContact={jest.fn()}
      onShowTours={jest.fn()}
    />
  );
}

const kept = (value: Record<string, unknown>): KeptDraft => ({
  kind: 'contact-edit',
  userId: 'anna',
  savedAt: 0,
  value: {
    contactId: 'c1',
    firstName: 'Lena',
    lastName: '',
    displayName: '',
    methods: {},
    ...value,
  },
});

const addRow = () => ({
  label: screen.getByPlaceholderText('Label (optional, e.g. Mobile)') as HTMLInputElement,
});

beforeEach(() => {
  resetDrafts();
  sessionUser.setState({ id: 'anna' });
  useContactsStore.setState({ contacts: [contact], isLoading: false });
});

// A contact's edit across a reload (#40): a method typed into the add row is unsaved too.
describe('ContactDetailView (web) across a reload', () => {
  it('should keep a method typed into the add row, and nothing for an add row left empty', () => {
    const { unmount } = render(<View start="edit" />);
    fireEvent.click(screen.getByText('Add method'));
    storeOpenDrafts();
    expect(takeKeptDraft('anna')).toBeNull();

    fireEvent.change(addRow().label, { target: { value: 'Office' } });
    storeOpenDrafts();

    expect(takeKeptDraft('anna')?.value).toMatchObject({
      contactId: 'c1',
      adding: { type: 'phone', label: 'Office' },
    });
    unmount();
  });

  it('should open in edit mode with the add row as typed, the restored notice beside it', () => {
    handOver(kept({ adding: { type: 'email', value: 'lena@example.com', label: 'Office' } }));
    render(<View />);

    const notice = screen.getByText('Unsaved changes restored');
    expect(screen.getAllByText('Unsaved changes restored')).toHaveLength(1);
    const input = screen.getByDisplayValue('lena@example.com') as HTMLInputElement;
    expect(input.type).toBe('email');
    expect(addRow().label.value).toBe('Office');
    // Under the contact's methods: the notice goes with the row, so both come into view together.
    expect(notice.closest('div[role="status"]')!.parentElement!.contains(input)).toBe(true);
  });

  it('should say nothing and keep nothing once the restored method is added (saved at once)', async () => {
    useContactsStore.setState({ addMethodToContact: jest.fn().mockResolvedValue(undefined) });
    handOver(kept({ adding: { type: 'email', value: 'lena@example.com', label: '' } }));
    const { unmount } = render(<View />);
    expect(screen.getByText('Unsaved changes restored')).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByText('Add')));
    storeOpenDrafts();

    expect(screen.queryByText('Unsaved changes restored')).toBeNull();
    expect(screen.getByText('Add method')).toBeTruthy(); // still editing
    expect(takeKeptDraft('anna')).toBeNull();
    unmount();
  });

  it('should say in the user’s language that an added address is already on the contact', async () => {
    useContactsStore.setState({
      addMethodToContact: jest.fn().mockRejectedValue(new DuplicateContactMethodError()),
    });
    handOver(kept({ adding: { type: 'email', value: 'lena@example.com', label: '' } }));
    render(<View />);

    await act(async () => fireEvent.click(screen.getByText('Add')));

    expect(screen.getByText('This email address is already saved for this contact.')).toBeTruthy();
    expect(screen.queryByText(/contact method is already saved/)).toBeNull();
  });

  it('should restore a draft kept before the add row was kept, without an add row', () => {
    handOver(kept({ firstName: 'Lea' }));
    render(<View />);

    expect(screen.getByDisplayValue('Lea')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Label (optional, e.g. Mobile)')).toBeNull();
    expect(screen.getByText('Add method')).toBeTruthy();
  });

  it('should drop the kept add row on Discard', () => {
    handOver(kept({ adding: { type: 'phone', value: '079 000 33 44', label: 'Office' } }));
    render(<View />);
    fireEvent.click(screen.getByText('Discard changes'));
    storeOpenDrafts();

    expect(screen.queryByText('Unsaved changes restored')).toBeNull();
    expect(screen.queryByPlaceholderText('Label (optional, e.g. Mobile)')).toBeNull();
    expect(takeKeptDraft('anna')).toBeNull();
  });
});
