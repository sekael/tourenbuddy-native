import { useEffect, useState } from 'react';

import { useContactsStore } from '@/features/contacts/presentation/stores/contacts-store';

import { useFriendshipsStore } from './stores/friendships-store';

/**
 * Whether these friends can be named in their final form: their numbers were looked up and the
 * contacts are loaded (the settle-then-render gate of `useFriendDisplayName`, for a list). Until
 * then the caller draws nothing that names them, so a fallback ("Unknown buddy") is never swapped
 * for the contact's name a moment later (#100). A failed lookup settles too, or an offline cold
 * start would wait forever.
 */
export function useFriendNamesSettled(userIds: string[]): boolean {
  const key = [...new Set(userIds)].sort().join();
  const phoneMap = useFriendshipsStore((s) => s.userIdToPhoneMap);
  const contactsLoaded = useContactsStore((s) => s.hasLoaded);
  const [settledKey, setSettledKey] = useState<string | null>(null);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    // Not every host page loads contacts (the gate would never settle there).
    const contacts = useContactsStore.getState();
    if (!contacts.hasLoaded && !contacts.isLoading) void contacts.loadContacts();
    void Promise.resolve(useFriendshipsStore.getState().ensurePhones(key.split(',')))
      .catch(() => {})
      .then(() => {
        if (alive) setSettledKey(key);
      });
    return () => {
      alive = false;
    };
  }, [key]);

  if (!key) return true;
  return contactsLoaded && (settledKey === key || key.split(',').every((id) => phoneMap.has(id)));
}
