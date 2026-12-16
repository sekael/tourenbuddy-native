import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Screen } from '@/core/adaptive/screen';
import { ContactDetailPage } from '@/features/contacts/presentation/contact-detail-page';
import type { ImportResult } from '@/features/contacts/presentation/contact-import';
import {
  ContactsListPage,
  ImportResultsPage,
} from '@/features/contacts/presentation/contacts-list-page';
import { FriendRequestsPage } from '@/features/friendships/presentation/friend-requests-page';
import { demoContacts } from '@/features/onboarding/presentation/demo-entries';
import { useTourHere } from '@/features/onboarding/presentation/tour-return';
import {
  AvatarEmojiPage,
  EditProfilePage,
  PhonePage,
} from '@/features/user/presentation/profile-pages';

/**
 * The Contacts tab: the list, a contact, friend requests and an import's outcome pushed over it;
 * from the requests, the profile edit page and the phone page to verify a number (#78), so back
 * returns to the requests.
 */
export default function ContactsTab() {
  const { t } = useTranslation();
  // The app tour stands here: an empty list shows examples (#38).
  const tour = useTourHere('/contacts');
  const [path, setPath] = useState<string[]>([]);
  const [results, setResults] = useState<ImportResult[]>([]);
  const push = (value: string) => setPath((p) => [...p, value]);
  const pop = () => setPath((p) => p.slice(0, -1));
  // A friend request's notification opens the requests; a contact just added opens it.
  const { open } = useLocalSearchParams<{ open?: string }>();
  const navigation = useNavigation();
  const [opened, setOpened] = useState<string | undefined>(undefined);
  if (open !== opened) {
    setOpened(open);
    if (open === 'requests' || open?.startsWith('contact:')) setPath([open]);
  }
  // Used once: a second notification for the same page opens it again.
  useEffect(() => {
    if (open) navigation.setParams({ open: undefined } as never);
  }, [open, navigation]);
  // The profile pages opened from the requests are a detour (#78): left, the tab shows the requests
  // again, not a Profile page.
  const detour = path.includes('profile-edit');
  useEffect(() => {
    if (!detour) return;
    return navigation.addListener('blur', () =>
      setPath((p) => (p.includes('profile-edit') ? p.slice(0, p.indexOf('profile-edit')) : p)),
    );
  }, [detour, navigation]);

  return (
    <Screen
      path={path}
      onPathChange={setPath}
      renderPage={(value) => {
        if (value === 'requests')
          return <FriendRequestsPage onVerifyPhone={() => push('profile-edit')} />;
        if (value === 'profile-edit') return <EditProfilePage onDone={pop} onPush={push} />;
        if (value === 'phone') return <PhonePage onDone={pop} />;
        if (value === 'avatar-emoji') return <AvatarEmojiPage onDone={pop} />;
        if (value === 'import') return <ImportResultsPage results={results} onDone={pop} />;
        if (value.startsWith('contact:'))
          return <ContactDetailPage id={value.slice(8)} onGone={pop} />;
        return null;
      }}
    >
      <ContactsListPage
        demo={tour ? demoContacts(t as unknown as (key: string) => string) : null}
        onOpen={(id) => push(`contact:${id}`)}
        onRequests={() => push('requests')}
        onImported={(next) => {
          setResults(next);
          push('import');
        }}
      />
    </Screen>
  );
}
