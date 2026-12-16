import { useTranslation } from 'react-i18next';

import { BaseButton } from './base-button.web';
import { BaseIcon } from './base-icon.web';
import { classes } from './classes';
import styles from './restored-notice.module.css';

const c = classes(styles);

/**
 * At the top of a form opened again after a reload (#40): what happened, and the way to drop the
 * values brought back (it closes the form as it was saved last).
 */
export function RestoredNotice({ onDiscard }: { onDiscard: () => void }) {
  const { t } = useTranslation('web');
  return (
    <div className={c('notice')} role="status">
      <BaseIcon name="history" className={c('icon')} />
      <div className={c('text')}>
        <p className={c('title')}>{t('drafts.restored')}</p>
        <p className={c('body')}>{t('drafts.restoredBody')}</p>
      </div>
      <BaseButton
        variant="text"
        size="sm"
        type="button"
        className={c('discard')}
        onClick={onDiscard}
      >
        {t('drafts.discard')}
      </BaseButton>
    </div>
  );
}
