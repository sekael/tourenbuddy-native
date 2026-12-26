import { classes } from '@/core/web/classes';

import styles from './auth-hero-layout.module.css';

const c = classes(styles);

/** The sign-in pages: the start page and `/auth/*` but the legal text, which is a light page. */
export const hasAuthPhoto = (pathname: string) =>
  pathname === '/' || (pathname.startsWith('/auth/') && pathname !== '/auth/legal');

/**
 * The sign-in backdrop photo, mounted once by the root layout above the route, not by each page:
 * a page that mounts its own `<img>` downloads it again on every step (the dev server sends it
 * `no-store`), and the card stood on grey until the download finished (#100).
 */
export function AuthPhoto() {
  return (
    <div className={c('photo')} aria-hidden="true">
      <picture className={c('background')}>
        <source media="(max-width: 768px)" srcSet="/app/background-mobile.webp" />
        <img src="/app/background-desktop.webp" alt="" />
      </picture>
    </div>
  );
}
