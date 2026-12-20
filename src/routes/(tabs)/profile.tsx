import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';

import { Screen } from '@/core/adaptive/screen';
import {
  CalendarFeedHelpPage,
  CalendarSyncPage,
} from '@/features/calendar/presentation/calendar-sync-page';
import {
  ActivityLimitsPage,
  RecommendationLimitsPage,
} from '@/features/conditions/presentation/limits-pages';
import { ScoringHelpPage } from '@/features/conditions/presentation/scoring-help-page';
import { NotificationSettingsPage } from '@/features/notifications/presentation/notification-settings-page';
import type { TourType } from '@/features/tours/data/models/tour-type';
import { useTermsEffective } from '@/features/terms/presentation/stores/terms-store';
import { AboutPage } from '@/features/user/presentation/about-pages';
import {
  AvatarEmojiPage,
  DeleteAccountPage,
  EditProfilePage,
  PhonePage,
  ProfilePage,
} from '@/features/user/presentation/profile-pages';

const PAGES = [
  'edit',
  'phone',
  'notifications',
  'sync',
  'recommendations',
  'scoring',
  'privacy',
  'terms',
  'imprint',
];

/** The Profile tab: the overview, its settings pushed over it (`?open=` opens one from a link). */
export default function ProfileTab() {
  const { open } = useLocalSearchParams<{ open?: string }>();
  const [path, setPath] = useState<string[]>([]);
  const pop = () => setPath((p) => p.slice(0, -1));
  const push = (page: string) => setPath((p) => [...p, page]);
  const effective = useTermsEffective();

  // A link's page opens once per link (state adjusted while rendering, not in an effect).
  const navigation = useNavigation();
  const [opened, setOpened] = useState<string | undefined>(undefined);
  const [linked, setLinked] = useState(false);
  if (open !== opened) {
    setOpened(open);
    if (open && PAGES.includes(open)) {
      setPath([open]);
      setLinked(true);
    }
  }
  // Used once: the tab stays mounted, so the same link again (the app tour's phone row) must
  // differ from what it last saw.
  useEffect(() => {
    if (open) navigation.setParams({ open: undefined } as never);
  }, [open, navigation]);
  // A page a link opened is a detour: left, the tab is the overview again, not that page (#78).
  useEffect(() => {
    if (!linked) return;
    return navigation.addListener('blur', () => {
      setPath([]);
      setLinked(false);
    });
  }, [linked, navigation]);

  return (
    <Screen
      path={path}
      onPathChange={setPath}
      renderPage={(value) => {
        if (value === 'edit') return <EditProfilePage onDone={pop} onPush={push} />;
        if (value === 'phone') return <PhonePage onDone={pop} />;
        if (value === 'delete') return <DeleteAccountPage />;
        if (value === 'avatar-emoji') return <AvatarEmojiPage onDone={pop} />;
        if (value === 'notifications') return <NotificationSettingsPage />;
        if (value === 'sync') return <CalendarSyncPage onHelp={() => push('sync-help')} />;
        if (value === 'sync-help') return <CalendarFeedHelpPage />;
        if (value === 'recommendations')
          return <RecommendationLimitsPage onOpen={(type) => push(`limits:${type}`)} />;
        if (value === 'scoring')
          return <ScoringHelpPage onOpenLimits={() => push('recommendations')} />;
        if (value.startsWith('limits:'))
          return <ActivityLimitsPage type={value.slice('limits:'.length) as TourType} />;
        if (value === 'privacy' || value === 'terms' || value === 'imprint')
          return <AboutPage name={value} effective={value === 'imprint' ? null : effective} />;
        return null;
      }}
    >
      <ProfilePage onPush={push} />
    </Screen>
  );
}
