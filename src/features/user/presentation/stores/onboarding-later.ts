import Storage from 'expo-sqlite/kv-store';

/** What a user put off at sign-in: the name step, or the welcome's tour. */
export type Later = 'name' | 'welcome';

const key = (userId: string, what: Later) => `onboarding-later:${what}:${userId}`;

/** Put off on this device by this user: it isn't asked again at the next launch. */
export function isLater(userId: string, what: Later): boolean {
  try {
    return Storage.getItemSync(key(userId, what)) === '1';
  } catch {
    return false;
  }
}

export function rememberLater(userId: string, what: Later): void {
  try {
    Storage.setItemSync(key(userId, what), '1');
  } catch {
    // ponytail: unsaved, it is asked again at the next launch, as before.
  }
}
