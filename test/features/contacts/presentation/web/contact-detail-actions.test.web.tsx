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
});
