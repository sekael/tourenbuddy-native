import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';

import { BaseIcon } from '@/core/web/base-icon.web';
import { classes } from '@/core/web/classes';
import { useIsDesktop } from '@/core/web/use-media-query.web';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { useInboxAttention } from '@/features/notifications/presentation/inbox-sheet';

import styles from './nav-bar.module.css';
import { PLACES, type PlacePath } from './web-routes';

const c = classes(styles);

/**
 * The map is in a task (a point pick, the route step, drawing, tour creation, an offline region):
 * on a phone the bar gives way, as the app's sheet covers its tab bar. The map page sets it.
 */
export const navTask = create<{ active: boolean }>(() => ({ active: false }));

const ITEMS: Record<
  PlacePath,
  { icon: string; label: 'map' | 'calendar' | 'contacts' | 'profile' }
> = {
  '/map': { icon: 'map', label: 'map' },
  '/calendar': { icon: 'calendar_today', label: 'calendar' },
  '/contacts': { icon: 'group', label: 'contacts' },
  '/profile': { icon: 'account_circle', label: 'profile' },
};

/** A count as the app's tab badge shows it: nothing at zero, "9+" beyond nine. */
export const badgeText = (count: number) => (count <= 0 ? null : count > 9 ? '9+' : String(count));

/**
 * The app's four places on the web (polish-web D4): a bottom bar on a phone, a rail from 600 px.
 * Plain links; the map page follows the address. Contacts counts pending friend requests, Profile
 * the inbox entries that need attention, as the app's tabs do.
 */
export function NavBar() {
  const { t } = useTranslation();
  const { t: tw } = useTranslation('web');
  const pathname = usePathname();
  const isDesktop = useIsDesktop();
  const task = navTask((s) => s.active);
  const requests = useFriendshipsStore(
    (s) => s.incoming.filter((r) => r.status === 'pending').length,
  );
  const attention = useInboxAttention();
  const hidden = task && !isDesktop;

  // The map's controls, panels and toasts keep clear of the bar or the rail.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('has-nav-rail', isDesktop);
    root.classList.toggle('has-nav-bar', !isDesktop && !hidden);
    return () => root.classList.remove('has-nav-rail', 'has-nav-bar');
  }, [isDesktop, hidden]);

  const badges: Partial<Record<PlacePath, number>> = {
    '/contacts': requests,
    '/profile': attention,
  };
  return (
    <nav
      className={c('nav', isDesktop ? 'nav--rail' : 'nav--bar', { 'nav--hidden': hidden })}
      aria-label={tw('shell.navigation')}
      inert={hidden || undefined}
    >
      {isDesktop && <img className={c('brand')} src="/icons/icon-192.png" alt="" />}
      {PLACES.map((path) => {
        const item = ITEMS[path];
        const selected = pathname === path;
        const badge = badgeText(badges[path] ?? 0);
        const label = t(`shell.tabs.${item.label}`);
        return (
          <a
            key={path}
            href={path}
            onClick={(e) => {
              // A new tab or window stays the browser's; a plain click switches the place.
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              if (!selected) router.replace(path);
            }}
            className={c('item', { 'item--selected': selected })}
            aria-current={selected ? 'page' : undefined}
            data-tour={`nav-${item.label}`}
          >
            <span className={c('indicator')}>
              <BaseIcon name={item.icon} className={c('icon')} />
              {badge && (
                <span className={c('badge')} aria-hidden="true">
                  {badge}
                </span>
              )}
            </span>
            <span className={c('label')}>
              {label}
              {badge && <span className={c('visually-hidden')}>, {badge}</span>}
            </span>
          </a>
        );
      })}
    </nav>
  );
}
