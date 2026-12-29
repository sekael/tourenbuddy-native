import {
  DuplicateContactAcrossContactsError,
  DuplicateContactMethodError,
  TooManyFriendRequestsError,
  userErrorKey,
} from '@/core/exceptions';

describe('userErrorKey', () => {
  it('should give no key for what the server said, so a screen shows its own text', () => {
    expect(
      userErrorKey(new Error('new row violates row-level security policy for table "contacts"')),
    ).toBeNull();
  });

  it('should give no key for an error of the app without a text for the user', () => {
    expect(userErrorKey(new Error('Contact no longer exists'))).toBeNull();
  });

  it('should give no key for something thrown that is no error', () => {
    expect(userErrorKey({ i18nKey: 'friendships.tooManyRequests' })).toBeNull();
    expect(userErrorKey(undefined)).toBeNull();
  });

  it.each([
    [new TooManyFriendRequestsError(), 'friendships.tooManyRequests'],
    [new DuplicateContactMethodError(), 'contacts.errors.duplicateMethod'],
    [new DuplicateContactAcrossContactsError(), 'contacts.errors.duplicateAcrossContacts'],
  ])('should give the key of an error that brings its own text (%#)', (error, key) => {
    expect(userErrorKey(error)).toBe(key);
  });
});
