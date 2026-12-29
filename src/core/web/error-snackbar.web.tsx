import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import styles from './error-snackbar.module.css';
import { BaseIcon } from './base-icon.web';
import { classes } from './classes';
import { keepClearOfControls } from './keep-clear-of-controls.web';
import { Transition } from './transition.web';

const c = classes(styles);

/**
 * The PWA's `<ErrorSnackbar>`: a bottom message, an error or (`info`) a neutral hint. Mounted on
 * <body>: a page that is `position: fixed` (the map page) is a layer of its own, and a snackbar
 * inside it stayed under every full-screen editor, however high its z-index (#100).
 */
export function ErrorSnackbar({
  message,
  visible,
  info,
  onDismiss,
}: {
  message: string;
  visible: boolean;
  info?: boolean;
  onDismiss?: () => void;
}) {
  const { t } = useTranslation('web');
  return createPortal(
    <Transition name="snackbar" cls={c}>
      {visible && (
        <div
          ref={keepClearOfControls}
          className={c('snackbar', info ? 'info' : 'error')}
          role={info ? 'status' : 'alert'}
        >
          <span className={c('message')}>{message}</span>
          {/* An icon alone names nothing. */}
          <button
            type="button"
            className={c('dismiss-btn')}
            aria-label={t('core.drawer.close')}
            onClick={onDismiss}
          >
            <BaseIcon name="close" size="sm" />
          </button>
        </div>
      )}
    </Transition>,
    document.body,
  );
}
