import { useEffect, useMemo, useRef, useState } from 'react';

import { normalizePhone, phoneKey } from '@/core/utils/phone-normalize';
import type { Contact } from '@/features/contacts/domain/entities/contact';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';

/**
 * The phone → user id directory for the contacts' numbers (the PWA's `useContactFriendshipMap`):
 * asks for the numbers it does not know yet, once the caller's phone is verified. Each number is
 * asked once per open list: the server counts lookups against a daily budget (docs/security.md,
 * D3), and asking again for the numbers without an account at every reload of the list used it up.
 * A number whose owner signs up meanwhile, or whose lookup failed, shows at the next opening.
 *
 * Friends and people a request is pending with come from the friends' directory, which the server
 * answers without counting: over the budget the lookup says "nobody", and a friend's contact lost
 * its friend label and its delete warning while deleting it still ended the friendship (#100,
 * round 16). So a friend is a friend here whatever the lookup said, also one who became one since.
 */
export function usePhoneDirectory(contacts: Contact[], verified: boolean) {
  const [map, setMap] = useState(() => new Map<string, string>());
  const known = useRef(map);
  known.current = map;
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!verified || contacts.length === 0) return;
    const unknown = new Set<string>();
    for (const contact of contacts)
      for (const m of contact.contactMethods) {
        if (m.methodType !== 'phone') continue;
        const norm = normalizePhone(m.value);
        if (norm.ok && !known.current.has(norm.e164) && !asked.current.has(norm.e164))
          unknown.add(norm.e164);
      }
    if (unknown.size === 0) return;
    for (const phone of unknown) asked.current.add(phone);
    void useFriendshipsStore
      .getState()
      .findUsersByPhones([...unknown])
      .then((matches) => {
        if (!matches.length) return;
        setMap((prev) => {
          const next = new Map(prev);
          for (const m of matches) next.set(m.phone, m.userId);
          return next;
        });
      });
  }, [contacts, verified]);

  const friendIds = useFriendshipsStore((s) => s.friendUserIds);
  const pendingIds = useFriendshipsStore((s) => s.pendingRequestUserIds);
  const directory = useFriendshipsStore((s) => s.userIdToPhoneMap);
  useEffect(() => {
    if (verified && friendIds.size + pendingIds.size > 0)
      void useFriendshipsStore.getState().ensurePhones([...friendIds, ...pendingIds]);
  }, [friendIds, pendingIds, verified]);
  const merged = useMemo(() => {
    const next = new Map(map);
    for (const id of [...friendIds, ...pendingIds]) {
      const phone = directory.get(id);
      if (phone) next.set(phoneKey(phone), id);
    }
    return next;
  }, [map, friendIds, pendingIds, directory]);
  return [merged, setMap] as const;
}
