import { act, fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import type { Contact } from '@/features/contacts/domain/entities/contact';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';
import { ContactDetailActions } from '@/features/contacts/presentation/web/contact-detail-actions.web';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';

import { signIn } from '../../../../support/auth';

const contact = {
  id: 'c1',
  userId: 'user-1',
  firstName: 'Lena',
  lastName: null,
  displayName: null,
  updatedAt: null,
  contactMethods: [],
} as Contact;

beforeEach(() => {
  signIn();
});

describe('ContactDetailActions (web) delete of a friend', () => {
  it('should flag the delete before the friendship is removed, and clear the flag when it fails', async () => {
    const flags: boolean[] = [];
    let fail!: (error: Error) => void;
    jest
      .spyOn(useFriendshipsStore.getState(), 'removeFriendship')
      .mockImplementation(() => new Promise<void>((_, reject) => (fail = reject)));
    jest
      .spyOn(useContactsStore.getState(), 'relationshipsForContact')
      .mockResolvedValue({ hasPending: false, hasFriendship: true });
    render(
      <ContactDetailActions
        contact={contact}
        linkedFriendUserId="user-2"
        onEdit={jest.fn()}
        onDeleting={(deleting) => flags.push(deleting)}
        onDeleted={jest.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('delete-btn'));
    await act(async () => {});
    fireEvent.click(screen.getByTestId('delete-confirm-btn'));

    // The friendship's removal is in flight: the page knows a delete is under way.
    expect(flags).toEqual([true]);
    await act(async () => fail(new Error('refused')));
    expect(flags).toEqual([true, false]);
  });

  // Round 19: with the friends not loaded the question read "Delete contact?", and the server
  // ended the friendship with the contact.
  it('should not ask a plain "Delete contact?" when the friends could not be loaded', async () => {
    jest
      .spyOn(useContactsStore.getState(), 'relationshipsForContact')
      .mockResolvedValue({ hasPending: false, hasFriendship: false, unknown: true });
    const deleteContact = jest.spyOn(useContactsStore.getState(), 'deleteContact');
    render(
      <ContactDetailActions
        contact={contact}
        onEdit={jest.fn()}
        onDeleting={jest.fn()}
        onDeleted={jest.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('delete-btn'));
    await act(async () => {});

    expect(screen.queryByTestId('delete-confirm-btn')).toBeNull();
    expect(screen.getByText(/friends could not be loaded/i)).toBeTruthy();
    expect(deleteContact).not.toHaveBeenCalled();
    // Free again for the next try.
    expect(screen.getByTestId('delete-btn')).toHaveProperty('disabled', false);
  });

  it('should ask only once the answer is there, with the friendship warning', async () => {
    let answer!: (value: { hasPending: boolean; hasFriendship: boolean }) => void;
    jest
      .spyOn(useContactsStore.getState(), 'relationshipsForContact')
      .mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    render(
      <ContactDetailActions
        contact={contact}
        onEdit={jest.fn()}
        onDeleting={jest.fn()}
        onDeleted={jest.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('delete-btn'));
    await act(async () => {});
    // Still loading: no question yet that could be confirmed without its warning.
    expect(screen.queryByTestId('delete-confirm-btn')).toBeNull();
    // Round 20: and the button shows that the tap arrived.
    expect(screen.getByTestId('delete-btn')).toHaveProperty('disabled', true);
    expect(screen.getByTestId('delete-btn').getAttribute('aria-busy')).toBe('true');

    await act(async () => answer({ hasPending: false, hasFriendship: true }));
    expect(screen.getByTestId('delete-confirm-btn')).toBeTruthy();
    expect(screen.getByText(/linked to a TourenBuddy friend/)).toBeTruthy();
  });
});
