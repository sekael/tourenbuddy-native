import type { TFunction } from 'i18next';
import { Alert } from 'react-native';

import { confirmDeleteContact } from '@/features/contacts/presentation/contact-delete';
import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';

const t = ((key: string) => key) as unknown as TFunction;

describe('confirmDeleteContact', () => {
  let alert: jest.SpyInstance;
  let deleteContact: jest.SpyInstance;

  beforeEach(() => {
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    deleteContact = jest
      .spyOn(useContactsStore.getState(), 'deleteContact')
      .mockResolvedValue(undefined as never);
  });
  afterEach(() => jest.restoreAllMocks());

  // Round 19 (web): with the friends not loaded the question read "Delete contact?", and the
  // server ended the friendship with the contact. The apps ask the same store.
  it('should say that the friends could not be loaded instead of asking a plain question', async () => {
    jest
      .spyOn(useContactsStore.getState(), 'relationshipsForContact')
      .mockResolvedValue({ hasPending: false, hasFriendship: false, unknown: true });

    await confirmDeleteContact(t, 'c1', null);

    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith('contacts.detailView.friendsUnknown');
    expect(deleteContact).not.toHaveBeenCalled();
  });

  it('should take a failed check for "unknown" too', async () => {
    jest
      .spyOn(useContactsStore.getState(), 'relationshipsForContact')
      .mockRejectedValue(new Error('boom'));

    await confirmDeleteContact(t, 'c1', null);

    expect(alert).toHaveBeenCalledWith('contacts.detailView.friendsUnknown');
  });

  it('should warn that the friendship ends for a contact the screen knows as a friend', async () => {
    jest
      .spyOn(useContactsStore.getState(), 'relationshipsForContact')
      .mockResolvedValue({ hasPending: false, hasFriendship: false, unknown: true });

    await confirmDeleteContact(t, 'c1', 'friend-1');

    expect(alert).toHaveBeenCalledWith(
      'contacts.detailView.deleteConfirm',
      'contacts.detailView.deleteFriendWarning',
      expect.any(Array),
    );
  });
});
