/** What a user put off at sign-in: the name step, or the welcome's tour. */
export type Later = 'name' | 'welcome';

const key = (userId: string, what: Later) => `onboarding.later.${what}.${userId}`;

/** Put off in this browser by this user: it isn't asked again at the next visit. */
export function isLater(userId: string, what: Later): boolean {
  try {
    return window.localStorage.getItem(key(userId, what)) === '1';
  } catch {
    return false;
  }
}

export function rememberLater(userId: string, what: Later): void {
  try {
    window.localStorage.setItem(key(userId, what), '1');
  } catch {
    // Private mode: it is asked again at the next visit, as before.
  }
}
