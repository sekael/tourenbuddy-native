import { UpdateGate } from '@/core/update/update-screen';
import { notificationIdIn, takeLink } from '@/core/links/resolve';
import { AlertHost } from '@/core/adaptive/alert';
import '@/core/theme/load-fonts';
import '@/core/offline/session';

import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { setOptions as setLaunchScreenOptions } from 'expo-splash-screen';
import {
  router,
  SplashScreen,
  Stack,
  useGlobalSearchParams,
  usePathname,
  type Href,
} from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StatusBar, StyleSheet, View } from 'react-native';

import {
  useFormModalOptions,
  fitSheetOptions,
  mapSheetOptions,
  sheetLayout,
  sheetOptions,
  welcomeSheetOptions,
  useStepSheetOptions,
} from '@/core/adaptive/sheet';
import { useDeviceLocale } from '@/core/i18n';
import { registerDraftTriggers } from '@/core/drafts/drafts';
import { registerFlushTriggers } from '@/core/offline/triggers';
import { PageBanner } from '@/core/adaptive/page-banner';
import { PageReturn } from '@/core/adaptive/page-return';
import { color } from '@/core/theme/tokens';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import { openNotificationLink } from '@/features/notifications/presentation/inbox-navigation';
import {
  OfflineBanner,
  useOfflineStatus,
  watchOfflineFlashes,
} from '@/features/shell/presentation/offline-status';
import { forgetSignedOutDevice } from '@/features/notifications/presentation/stores/notifications-store';
import { restoredDraftFor, useDraftRestore } from '@/features/shell/presentation/draft-restore';
import { useSessionStores } from '@/features/shell/presentation/session-stores';
import { useUserProfileStore } from '@/features/user/presentation/stores/user-profile-store';
import { useTermsGate } from '@/features/terms/presentation/stores/terms-store';
import { useFollowTour, useTourWayBack } from '@/features/onboarding/presentation/tour-return';

registerFlushTriggers();
registerDraftTriggers();

// A push while the app is open shows as a banner too; the inbox updates on its own. iOS shows it
// silently; Android pops up only a notification that alerts (a silent one only lists).
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: Platform.OS === 'android',
      shouldSetBadge: false,
    }),
  });
}

/**
 * Android: pushes go to the app's own channel (`defaultChannel` in the app config), important
 * enough to pop up as a banner, as they do on iOS; without it Firebase files them under a generic
 * one that only lists them. Its name follows the app's language.
 */
function useNotificationChannel() {
  const { t } = useTranslation();
  const name = t('notifications.sectionTitle');
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    void Notifications.setNotificationChannelAsync('default', {
      name,
      importance: AndroidImportance.HIGH,
    });
  }, [name]);
}

/**
 * Opens what a tapped push or a link with `?notification=<id>` is about (notification-inbox),
 * once the user is signed in: the push that launched the app, later taps, and universal links.
 */
let launchHandled = false;

function useNotificationOpens(signedIn: boolean) {
  const { t } = useTranslation();
  const { notification } = useGlobalSearchParams<{ notification?: string }>();
  const pathname = usePathname();

  // A link (the URL now, or held from before sign-in) is followed once the signed-in app shows: a
  // notification opens its entry, any other app path opens unless the app already shows it. A new
  // account's welcome sheet comes first; the link waits for it to close.
  useEffect(() => {
    if (!signedIn || pathname.startsWith('/auth') || pathname === '/welcome') return;
    const held = takeLink();
    const id = notificationIdIn(`?notification=${notification ?? ''}`) ?? notificationIdIn(held);
    if (notification) router.setParams({ notification: undefined });
    if (id) void openNotificationLink(id, t);
    else if (held && held !== '/' && held.split('?')[0] !== pathname) router.navigate(held as Href);
  }, [signedIn, pathname, notification, t]);

  useEffect(() => {
    if (!signedIn || Platform.OS === 'web') return;
    const open = (response: Notifications.NotificationResponse) => {
      const id = notificationIdIn(response.notification.request.content.data?.url);
      if (id) void openNotificationLink(id, t);
    };
    // The push that launched the app opens once, not again after a later sign-in.
    const last = Notifications.getLastNotificationResponse();
    if (last && !launchHandled) open(last);
    launchHandled = true;
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, [signedIn, t]);
}

/**
 * A new account names itself and sees what the app does (onboarding-tour): the welcome sheet, once
 * per launch and account, while the profile asks for it or has no name yet (and the name step was
 * not skipped). Per account: a second new account on this phone after a sign-out (a friend's) gets
 * its own; once per launch only, it got none (#79 review).
 */
let welcomed: string | null = null;

function useWelcome(userId: string | null) {
  const profile = useUserProfileStore((s) => s.profile);
  const nameSkipped = useUserProfileStore((s) => s.nameSkipped);
  const welcomeSkipped = useUserProfileStore((s) => s.welcomeSkipped);
  // Each until done, or put off on this device.
  const due =
    !!userId &&
    !!profile &&
    ((profile.onboardingTourShowAtSignIn && !welcomeSkipped) ||
      (!profile.firstName?.trim() && !nameSkipped));

  useEffect(() => {
    // A form reopened after a restart (#40) is what the user came back to.
    if (!due || welcomed === userId || restoredDraftFor(userId)) return;
    welcomed = userId;
    router.push('/welcome');
  }, [due, userId]);
}

// A deep link straight to a sheet still has the tabs beneath it to return to.
export const unstable_settings = { anchor: '(tabs)' };

// The launch screen stays until the session is known, so neither sign-in nor the map flashes.
// It is a full-screen photo (iOS): it dissolves into the app rather than cutting to it.
void SplashScreen.preventAutoHideAsync();
setLaunchScreenOptions({ fade: true, duration: 300 });

/**
 * The routes follow the session, both ways, in one place: signed out, only sign-in is reachable;
 * signed in, the tabs and the sheets above them. When the session changes, Expo Router leaves the
 * screens that became unreachable, with their history. While the session is restored, under the
 * launch screen, the signed-in side stays open too (sign-in is, since nobody is signed in yet), so
 * the address the app was opened at is kept for a signed-in user instead of bouncing through
 * sign-in to the map. Signed in without the current terms accepted (terms-acceptance), only the
 * terms page is reachable.
 */
export default function RootLayout() {
  useDeviceLocale();
  const initialize = useAuthStore((state) => state.initialize);
  const isLoading = useAuthStore((state) => state.isLoading);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const signedIn = userId !== null;
  // terms-acceptance: nothing of the app runs, and no store writes, before the terms are accepted.
  const gate = useTermsGate(userId);
  const accepted = gate === 'pass';
  // The first answer for this user: the app stays covered (the launch screen on iOS and Android)
  // and its routes stay open, so the address it was opened at is kept.
  const checking = signedIn && gate === 'loading';
  useSessionStores(accepted ? userId : null);
  useNotificationOpens(signedIn && accepted);
  // Before the welcome: a reopened form keeps it away this launch.
  useDraftRestore(accepted ? userId : null);
  useWelcome(accepted ? userId : null);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    if (!isLoading && !checking) SplashScreen.hide();
  }, [isLoading, checking]);

  // Signed out, at launch or after any sign-out: no badge and no pushes for whoever was here.
  useEffect(() => {
    if (!isLoading && !signedIn) void forgetSignedOutDevice();
  }, [isLoading, signedIn]);

  useEffect(() => (signedIn ? watchOfflineFlashes() : undefined), [signedIn]);
  useNotificationChannel();
  const formOptions = useFormModalOptions();
  const stepSheetOptions = useStepSheetOptions();
  const status = useOfflineStatus();
  const banner = signedIn && status ? <OfflineBanner status={status} /> : null;
  const pathname = usePathname();
  useFollowTour(pathname);
  const wayBack = useTourWayBack(pathname);

  return (
    <PageBanner.Provider value={banner}>
      {/* Android: dark clock and icons over the light app, as iOS shows them (its theme's default is
          light ones, unreadable over the map); the signed-out photo screens turn them light. */}
      {Platform.OS === 'android' ? <StatusBar barStyle="dark-content" /> : null}
      <PageReturn.Provider value={wayBack}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: color.background },
          }}
          screenLayout={sheetLayout}
        >
          <Stack.Protected
            guard={isLoading || (signedIn && (accepted || checking))}
            redirectTo={signedIn ? '/accept-terms' : '/auth'}
          >
            <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
            <Stack.Screen name="tours" options={mapSheetOptions} />
            <Stack.Screen name="tour/[id]" options={mapSheetOptions} />
            <Stack.Screen name="tour/edit" options={formOptions} />
            <Stack.Screen name="tour/suggestions" options={mapSheetOptions} />
            <Stack.Screen name="tour/add-segment" options={mapSheetOptions} />
            <Stack.Screen name="tour-overlaps" options={mapSheetOptions} />
            <Stack.Screen name="plan" options={stepSheetOptions} />
            <Stack.Screen name="draw" options={stepSheetOptions} />
            <Stack.Screen name="stack" options={mapSheetOptions} dangerouslySingular />
            <Stack.Screen name="trail" options={mapSheetOptions} dangerouslySingular />
            {/* Dimmed: a contact has nothing to do with what is behind it, and a live Contacts tab
              under it would open the same contact again, full screen. */}
            <Stack.Screen
              name="contact/[id]"
              options={{ ...mapSheetOptions, sheetLargestUndimmedDetentIndex: 'none' }}
            />
            <Stack.Screen name="contact/edit" options={formOptions} />
            <Stack.Screen name="inbox" options={mapSheetOptions} />
            <Stack.Screen name="offline-maps" options={fitSheetOptions} />
            <Stack.Screen name="map-layers" options={fitSheetOptions} />
            {/* Over the layers sheet, at full height; it can come down to half, the map live. */}
            <Stack.Screen
              name="legend"
              options={{ ...mapSheetOptions, sheetInitialDetentIndex: 1 }}
            />
            <Stack.Screen name="search" options={mapSheetOptions} />
            <Stack.Screen name="feedback" options={fitSheetOptions} />
            <Stack.Screen name="sync-issues" options={mapSheetOptions} />
            <Stack.Screen name="welcome" options={welcomeSheetOptions} />
            <Stack.Screen name="password" options={sheetOptions} />
            <Stack.Screen name="passkeys" options={sheetOptions} />
          </Stack.Protected>
          <Stack.Protected guard={signedIn && !isLoading && !accepted && !checking} redirectTo="/">
            <Stack.Screen name="accept-terms" options={{ animation: 'fade' }} />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn} redirectTo="/">
            <Stack.Screen name="auth" options={{ animation: 'fade' }} />
          </Stack.Protected>
        </Stack>
        {/* The web has no launch screen: nothing of the app shows until the session and terms are known. */}
        {isLoading || checking ? <View style={styles.cover} /> : null}
      </PageReturn.Provider>
      <UpdateGate />
      <AlertHost />
    </PageBanner.Provider>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, backgroundColor: color.background },
});
