import { sessionUser } from '@/core/auth/session-user';
import { forgetKeptDraft } from '@/core/drafts/drafts';
import { createLogger } from '@/core/logging/logger';

import { resetCachedLoad } from './cached-load';
import { keepOnlyUserCache } from './entity-cache';
import { clearFileCache } from './file-cache';

const log = createLogger('OfflineSession');

function forgetFiles() {
  resetCachedLoad();
  try {
    clearFileCache();
  } catch (error) {
    log.warn('Could not delete cached files', error);
  }
}

const forgetSnapshots = (keep: string | null) =>
  void keepOnlyUserCache(keep).catch((error) => log.warn('Could not delete cached data', error));

/**
 * When the signed-in user changes (sign-out, or another account), every snapshot that is not the
 * new user's and the downloaded files are deleted (offline-data-cache), so nothing of anybody else
 * can show for the next one. Queued writes stay, tagged with their user's id, and replay at that
 * user's next sign-in on this device.
 */
sessionUser.subscribe((state, previous) => {
  if (previous.id === state.id) return;
  if (previous.id) forgetFiles();
  forgetSnapshots(state.id);
});

/**
 * The app started and nobody is signed in, for certain (no session, or one that was revoked or ran
 * out: not a refresh that could not be reached). A session that ends while the app is closed never
 * passes through a sign-out, so whatever its user left on the device (snapshots, downloaded files,
 * an unsaved form) goes here, before anybody else signs in (#100).
 */
export function forgetAccounts(): void {
  forgetFiles();
  forgetSnapshots(null);
  forgetKeptDraft();
}
