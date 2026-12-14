import { create } from 'zustand';

import { createLogger } from '@/core/logging/logger';
import { loadCachedFile } from '@/core/offline/file-cache';
import { UserProfileRepositoryImpl } from '@/features/user/data/repositories/user-profile-repository-impl';
import type { Avatar } from '@/features/user/domain/entities/avatar';

const log = createLogger('AvatarsStore');
const repository = new UserProfileRepositoryImpl();

type State = {
  /** Other users' avatars by user id, once asked for; null for one without (or not visible). */
  byUser: Record<string, Avatar | null>;
  /** A picture's local URI by storage path, once cached: a path never changes its bytes. */
  uris: Record<string, string>;
  /** Loads the avatars of these users, each once per session. */
  ensure: (userIds: string[]) => void;
  /** Downloads a picture into the file cache (or finds it there). */
  resolve: (path: string) => void;
  clear: () => void;
};

let asked = new Set<string>();
let resolving = new Set<string>();

/**
 * Who the people the user is connected to look like (#90): friends and senders of a pending
 * request, as the server lets the user see them. Asked once per session: a friend's new picture
 * shows from the next launch.
 */
export const useAvatarsStore = create<State>()((set, get) => ({
  byUser: {},
  uris: {},

  ensure: (userIds) => {
    const missing = [...new Set(userIds)].filter((id) => id && !asked.has(id));
    if (missing.length === 0) return;
    const session = asked;
    missing.forEach((id) => session.add(id));
    void repository
      .getAvatarsByUserIds(missing)
      .then((found) => {
        if (session !== asked) return;
        set((s) => ({
          byUser: {
            ...s.byUser,
            ...Object.fromEntries(missing.map((id) => [id, found.get(id) ?? null])),
          },
        }));
      })
      .catch((error: unknown) => {
        // Asked again next time (offline now, say).
        missing.forEach((id) => session.delete(id));
        log.warn('Could not load avatars', error);
      });
  },

  resolve: (path) => {
    if (get().uris[path] || resolving.has(path)) return;
    const session = resolving;
    session.add(path);
    void loadCachedFile(path, () => repository.getAvatarUrl(path)).then((uri) => {
      session.delete(path);
      if (uri && session === resolving) set((s) => ({ uris: { ...s.uris, [path]: uri } }));
    });
  },

  clear: () => {
    asked = new Set();
    resolving = new Set();
    set({ byUser: {}, uris: {} });
  },
}));
