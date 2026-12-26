import { createStore, useStore } from 'zustand';

/**
 * Set when this app session deleted the account. The start page says so until the user moves on
 * (the sign-in and sign-up pages clear it). Memory only: a reload starts without it, and an
 * ordinary sign-out never sets it.
 *
 * Here rather than in the user feature, because the start page (auth) reads it and features never
 * import each other's internals; `core/` holds what both share (as `session-trust.ts` does).
 */
const accountDeleted = createStore(() => ({ deleted: false }));

export function markAccountDeleted(): void {
  accountDeleted.setState({ deleted: true });
}

export function clearAccountDeleted(): void {
  accountDeleted.setState({ deleted: false });
}

/**
 * Whether the start page says the account was just deleted. Read live, not once at mount: the
 * server ends the session as it deletes the account, so the start page is up a moment before
 * the app marks the deletion, and a value taken at mount never showed the line (#100).
 */
export function useAccountDeletedNotice(): boolean {
  return useStore(accountDeleted, (s) => s.deleted);
}
