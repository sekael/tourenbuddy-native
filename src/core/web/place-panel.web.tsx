import { createContext, useContext, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { BaseIconButton } from './base-icon-button.web';
import { classes } from './classes';
import type { OverlayProps } from './dialog-window.web';
import styles from './place-panel.module.css';
import { useEscapeClose } from './use-escape-close.web';
import { useIsDesktop } from './use-media-query.web';

const c = classes(styles);

/**
 * Set around an overlay that is a place (Contacts, Profile, and what opens within them): its
 * `AdaptiveOverlay` renders as this panel instead of a sheet or dialog (polish-web D3).
 */
export const PlaceSurface = createContext(false);

export const usePlaceSurface = () => useContext(PlaceSurface);

/**
 * A place's page on the web: full screen above the navigation bar on a phone, a panel beside the
 * rail on a wider window with the map to its right. No grabber and no backdrop: a place is not
 * dismissed, it is left through the navigation. A dialog opened from within is a dialog again
 * (the provider resets for the children).
 */
export function PlacePanel({
  title,
  ariaLabel,
  showBack,
  onBack,
  onClose,
  headerActions,
  footer,
  children,
  onKeyDown,
  ref,
}: OverlayProps) {
  const { t } = useTranslation('web');
  const isDesktop = useIsDesktop();
  const body = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // A new page of the place starts at its top, and the keyboard and screen readers start there too
  // (not behind the map's markers).
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [title]);
  // Escape goes back within the place, and on a wider window closes it to the map. A phone's place
  // has no close: it is left through the navigation.
  useEscapeClose(showBack ? onBack : isDesktop ? onClose : undefined);

  const titleId = 'place-panel-title';
  return (
    <section
      ref={ref}
      className={c('place-panel', isDesktop ? 'place-panel--side' : 'place-panel--full')}
      aria-labelledby={title ? titleId : undefined}
      aria-label={!title ? ariaLabel : undefined}
      onKeyDown={onKeyDown}
    >
      <header className={c('header')}>
        {showBack && (
          <BaseIconButton
            name="arrow_back"
            variant="tonal"
            size="sm"
            label={t('core.drawer.back')}
            onClick={onBack}
          />
        )}
        {title ? (
          <h1
            ref={heading}
            id={titleId}
            tabIndex={-1}
            className={c('title', { 'title--small': showBack })}
          >
            {title}
          </h1>
        ) : (
          <div className={c('spacer')} />
        )}
        {headerActions}
        {isDesktop && onClose && (
          <BaseIconButton
            name="close"
            variant="tonal"
            size="sm"
            label={t('core.drawer.close')}
            onClick={onClose}
          />
        )}
      </header>
      <div ref={body} className={c('body')}>
        <PlaceSurface.Provider value={false}>{children}</PlaceSurface.Provider>
      </div>
      {footer && <div className={c('footer')}>{footer}</div>}
    </section>
  );
}
