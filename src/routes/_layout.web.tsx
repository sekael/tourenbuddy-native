import '@/core/adaptive/alert';
import '@/core/theme/load-fonts';
import '@/core/offline/session';
// The theme's layers, in order, as JS imports: Metro's dev server drops a CSS `@import`.
import '@/core/web/theme/tokens.css';
import '@/core/web/theme/typography.css';
import '@/core/web/theme/safe-area.css';
import '@/core/web/theme/global.css';

import { Redirect, Slot, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useStore } from 'zustand';

import { sessionTrust } from '@/core/auth/session-trust';
import { registerDraftTriggers } from '@/core/drafts/drafts';
import { useDeviceLocale } from '@/core/i18n';
import { connectivity } from '@/core/offline/online';
import { registerFlushTriggers } from '@/core/offline/triggers';
import { OfflineIndicator } from '@/core/web/offline-indicator.web';
import { OfflineSyncStatus } from '@/core/web/offline-sync-status.web';
import { UpdatePrompt } from '@/core/web/update-prompt.web';
import { registerServiceWorker } from '@/core/web/use-pwa-update.web';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import { AuthPhoto, hasAuthPhoto } from '@/features/auth/presentation/web/auth-photo.web';
import { MapPage } from '@/features/map/presentation/web/map-page.web';
import { forgetSignedOutDevice } from '@/features/notifications/presentation/stores/notifications-store';
import { useSessionStores } from '@/features/shell/presentation/session-stores';
import { NavBar } from '@/features/shell/presentation/web/nav-bar.web';
import { isMapPlace, isPlace, webRedirect } from '@/features/shell/presentation/web/web-routes';
import { useTermsGate } from '@/features/terms/presentation/stores/terms-store';
import { useUserProfileStore } from '@/features/user/presentation/stores/user-profile-store';

registerFlushTriggers();
registerServiceWorker();
registerDraftTriggers();

// No page zoom (global.css → Touch). iOS Safari zooms through its own gesture events; MapLibre
// reads raw touches, so cancelling these leaves the map's pinch-zoom intact.
for (const type of ['gesturestart', 'gesturechange'])
  document.addEventListener(type, (e) => e.preventDefault());

// No install banner, neither the app's nor Chrome's own (owner, 2026-11-23): it covered the guided
// tour. Installing stays in the browser's menu.
window.addEventListener('beforeinstallprompt', (e) => e.preventDefault());

/**
 * The web app's root (port-pwa-web D4): the PWA's shell on the PWA's addresses. The routes follow
 * the session, the terms and the profile in one place, the PWA's router guard as `webRedirect`;
 * nothing renders while one of them is not known yet, so no page flashes before its redirect.
 */
export default function WebRootLayout() {
  useDeviceLocale();
  const initialize = useAuthStore((s) => s.initialize);
  const isLoading = useAuthStore((s) => s.isLoading);
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const gate = useTermsGate(userId);
  const accepted = gate === 'pass';
  useSessionStores(accepted ? userId : null);

  // The profile is known once its first load for this user settled (the stores start above).
  const [settledFor, setSettledFor] = useState<string | null>(null);
  useEffect(() => {
    if (!accepted || !userId) return;
    return useUserProfileStore.subscribe((s, prev) => {
      if (prev.isLoading && !s.isLoading) setSettledFor(userId);
    });
  }, [accepted, userId]);
  const profile = useUserProfileStore((s) => s.profile);
  const profileLoading = useUserProfileStore((s) => s.isLoading);
  const nameSkipped = useUserProfileStore((s) => s.nameSkipped);
  const online = useStore(connectivity, (s) => s.online);
  const unverified = useStore(sessionTrust, (s) => s.unverified);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  // Signed out, at launch or after any sign-out: no push for whoever was here.
  useEffect(() => {
    if (!isLoading && !userId) void forgetSignedOutDevice();
  }, [isLoading, userId]);

  const pathname = usePathname();
  // A page opens at its top: the browser keeps the document's scroll position from one route to
  // the next, so at 200 % the code screen opened 231 px down, its heading out of view (#100).
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [pathname]);
  const params = useGlobalSearchParams<{ notification?: string }>();
  const target = isLoading
    ? 'wait'
    : webRedirect(pathname, {
        signedIn: userId !== null,
        gate,
        profile,
        profileKnown: profile !== null || (settledFor === userId && !profileLoading),
        nameSkipped,
        cannotLoad: !online || unverified,
      });

  // Waiting for the profile after a redirect was issued (`/map?notification=…`): the navigator stays
  // mounted, hidden, so the redirect lands; unmounted, expo-router sends it to `/` and drops the link.
  if (target === 'wait')
    return isLoading ? null : (
      <div style={{ display: 'none' }}>
        <Slot />
      </div>
    );
  // A notification link (`/?notification=<id>`) keeps its entry on the way to the map.
  const query =
    target === '/map' && params.notification ? `?notification=${params.notification}` : '';
  // A redirect needs a mounted navigator: without the Slot (a cold start at `/` signed in, an
  // unknown address) Expo Router re-dispatches it forever. The page it leaves stays hidden.
  // The map is one page under Map, Contacts and Profile (polish-web D1): rendered here, at a fixed
  // place in the tree, so switching between them never builds the map again; their routes render
  // nothing on the web.
  const settled = !target;
  return (
    <>
      {/* Above the route, not in its page: the sign-in pages change under one photo. Not on the
          way elsewhere: signed in at `/`, the photo would flash before the map. */}
      {!target && hasAuthPhoto(pathname) && <AuthPhoto />}
      <div style={{ display: target ? 'none' : 'contents' }}>
        {settled && isMapPlace(pathname) ? <MapPage /> : null}
        <Slot />
        {settled && isPlace(pathname) ? <NavBar /> : null}
      </div>
      {target ? (
        <Redirect href={`${target}${query}` as Href} />
      ) : (
        <>
          <OfflineIndicator />
          <OfflineSyncStatus />
          <UpdatePrompt />
        </>
      )}
    </>
  );
}
