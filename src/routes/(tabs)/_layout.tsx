import { usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useContext, useEffect } from 'react';
import { Platform } from 'react-native';
import { useTranslation } from 'react-i18next';

import { icons } from '@/core/adaptive/icons';
import { PageReturn } from '@/core/adaptive/page-return';
import { color, type } from '@/core/theme/tokens';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { useInboxAttention } from '@/features/notifications/presentation/inbox-sheet';
import { setAppBadge } from '@/features/notifications/presentation/stores/notifications-store';
import { TourReturn, useTourOnTab } from '@/features/onboarding/presentation/tour-return';

/**
 * iOS and Android: the system tab bar, Liquid Glass on iOS and the Material 3 navigation bar on
 * Android. Web has its own layout file.
 */
export default function TabsLayout() {
  const { t } = useTranslation();
  // The inbox's unread, still actionable entries on Profile; pending friend requests on Contacts.
  const attention = useInboxAttention();
  const requests = useFriendshipsStore(
    (s) => s.incoming.filter((r) => r.status === 'pending').length,
  );
  // The home screen's icon counts what Profile does.
  useEffect(() => setAppBadge(attention), [attention]);
  // Only on the tab the tour's row opened: a sheet it opened over the map has its own row.
  const touring = useTourOnTab(usePathname());
  // Android has no tab bar accessory: the tab's page takes the root's way back as its first row.
  const wayBack = useContext(PageReturn);
  // expo-router shows any text it is given, `hidden` or not: a zero gets none.
  const badge = (count: number) => (count > 9 ? '9+' : String(count));

  // iOS: the tabs' way back is their accessory, not each page's first row.
  return (
    <PageReturn.Provider value={touring && Platform.OS !== 'ios' ? wayBack : null}>
      <NativeTabs
        tintColor={color.primary}
        // Android only: iOS draws its own selection and uses the system font.
        indicatorColor={color.secondaryContainer}
        // Android: every tab named, as iOS does (Material's default names only the selected one).
        labelVisibilityMode="labeled"
        labelStyle={{ fontFamily: type.label.fontFamily }}
      >
        {/* Each tab's spoken name set with its label: left to the label, iOS kept the language the
            app launched in after a switch in Profile › Language (#79 review). */}
        {/* iOS 26: after a feature opened from the guided tour, the way back to it. */}
        {touring ? (
          <NativeTabs.BottomAccessory>
            <TourReturn />
          </NativeTabs.BottomAccessory>
        ) : null}
        <NativeTabs.Trigger name="index" accessibilityLabel={t('shell.tabs.map')}>
          <NativeTabs.Trigger.Label>{t('shell.tabs.map')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={icons.map.sf} md="map" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="calendar" accessibilityLabel={t('shell.tabs.calendar')}>
          <NativeTabs.Trigger.Label>{t('shell.tabs.calendar')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={icons.calendar.sf} md="calendar_month" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="contacts" accessibilityLabel={t('shell.tabs.contacts')}>
          <NativeTabs.Trigger.Label>{t('shell.tabs.contacts')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={icons.contacts.sf} md="group" />
          <NativeTabs.Trigger.Badge hidden={requests === 0}>
            {requests ? badge(requests) : undefined}
          </NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="profile" accessibilityLabel={t('shell.tabs.profile')}>
          <NativeTabs.Trigger.Label>{t('shell.tabs.profile')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={icons.profile.sf} md="account_circle" />
          <NativeTabs.Trigger.Badge hidden={attention === 0}>
            {attention ? badge(attention) : undefined}
          </NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>
      </NativeTabs>
    </PageReturn.Provider>
  );
}
