import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { BaseIcon } from './base-icon.web';
import { classes } from './classes';
import styles from './form-alert.module.css';

const c = classes(styles);

/**
 * A failure that belongs to a form, at its top and in its flow (#100). A floating message lay on
 * whatever was at the bottom of the screen, the form's own buttons included; this one covers
 * nothing. It scrolls into view as it appears and stays until it is closed or the form is sent
 * again.
 */
export function FormAlert({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss: () => void;
}) {
  const { t } = useTranslation('web');
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Optional call: jsdom has no `scrollIntoView`.
    if (message) alert.current?.scrollIntoView?.({ block: 'nearest' });
  }, [message]);
  if (!message) return null;
  return (
    <div ref={alert} className={c('alert')} role="alert">
      <BaseIcon name="warning" className={c('icon')} />
      <p className={c('text')}>{message}</p>
      <button
        type="button"
        className={c('dismiss')}
        aria-label={t('core.drawer.close')}
        onClick={onDismiss}
      >
        <BaseIcon name="close" size="sm" />
      </button>
    </div>
  );
}
