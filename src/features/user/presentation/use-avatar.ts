import { useEffect } from 'react';

import { useAvatarsStore } from './stores/avatars-store';
import { useUserProfileStore } from './stores/user-profile-store';

/** How an avatar shows (#90): a picture's local URI, else an emoji; neither, the initials. */
export type AvatarLook = { uri?: string; emoji?: string };

/** Who `userId` looks like: the signed-in user's own avatar, or a connected user's. */
export function useAvatar(userId: string | null | undefined): AvatarLook {
  const profile = useUserProfileStore((s) => s.profile);
  const own = !!userId && profile?.id === userId;
  const other = useAvatarsStore((s) => (userId && !own ? s.byUser[userId] : undefined));
  const path = own ? profile.avatarPath : (other?.path ?? null);
  const emoji = own ? profile.avatarEmoji : (other?.emoji ?? null);
  const uri = useAvatarsStore((s) => (path ? s.uris[path] : undefined));

  useEffect(() => {
    if (userId && !own) useAvatarsStore.getState().ensure([userId]);
  }, [userId, own]);
  useEffect(() => {
    if (path) useAvatarsStore.getState().resolve(path);
  }, [path]);

  return { uri, emoji: emoji ?? undefined };
}

/** The same for a list of other users: a lookup by user id, every id loaded once. */
export function useAvatars(userIds: string[]): (userId: string | null | undefined) => AvatarLook {
  const byUser = useAvatarsStore((s) => s.byUser);
  const uris = useAvatarsStore((s) => s.uris);
  const ids = userIds.join(',');
  const paths = userIds
    .map((id) => byUser[id]?.path)
    .filter(Boolean)
    .join(',');

  useEffect(() => {
    if (ids) useAvatarsStore.getState().ensure(ids.split(','));
  }, [ids]);
  useEffect(() => {
    if (paths) paths.split(',').forEach((p) => useAvatarsStore.getState().resolve(p));
  }, [paths]);

  return (userId) => {
    const avatar = userId ? byUser[userId] : null;
    return {
      uri: avatar?.path ? uris[avatar.path] : undefined,
      emoji: avatar?.emoji ?? undefined,
    };
  };
}

/** A name's initials, at most two ("Anna Muster" → "AM"). */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
}
