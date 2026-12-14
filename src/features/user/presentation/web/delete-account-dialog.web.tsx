import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { BaseButton } from '@/core/web/base-button.web';
import { BottomSheet } from '@/core/web/bottom-sheet.web';
import { classes } from '@/core/web/classes';
import { DialogWindow } from '@/core/web/dialog-window.web';
import { fadeOut, useExitAnimation } from '@/core/web/use-exit-animation.web';
import { useIsDesktop } from '@/core/web/use-media-query.web';
import { isDeletePhrase } from '@/features/user/domain/delete-phrase';

import styles from './delete-account-dialog.module.css';

const c = classes(styles);

/**
 * The PWA's account deletion confirmation: names what goes; the button opens up only once the phrase
 * is typed (#89); it cannot be dismissed while deleting.
 */
export function DeleteAccountDialog({
  deleting,
  error,
  onConfirm,
  onCancel,
}: {
  deleting: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation('web');
  const isDesktop = useIsDesktop();
  const hostEl = useRef<HTMLDivElement>(null);
  useExitAnimation(hostEl, fadeOut);
  const [typed, setTyped] = useState('');
  const phrase = t('user.profile.deleteAccount.phrase');
  const ready = isDeletePhrase(typed, phrase);
  const cancel = () => {
    if (!deleting) onCancel();
  };

  const content = (
    <>
      <div className={c('body')}>
        <p>{t('user.profile.deleteAccount.body')}</p>
        <p className={c('hint')}>{t('user.profile.deleteAccount.hint')}</p>
        <div className={c('field')}>
          <label htmlFor="delete-account-phrase" className={c('label')}>
            {t('user.profile.deleteAccount.typeLabel', { phrase })}
          </label>
          <input
            id="delete-account-phrase"
            className={c('input')}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && ready && !deleting && onConfirm()}
            placeholder={phrase}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            disabled={deleting}
            data-testid="delete-account-phrase"
          />
        </div>
        {error && (
          <p className={c('error')} role="alert">
            {error}
          </p>
        )}
      </div>
      <div className={c('actions')}>
        <BaseButton variant="secondary" size="sm" disabled={deleting} onClick={onCancel}>
          {t('user.shared.cancelBtn')}
        </BaseButton>
        <BaseButton
          variant="danger"
          size="sm"
          disabled={deleting || !ready}
          data-testid="delete-account-confirm"
          onClick={onConfirm}
        >
          {deleting
            ? t('user.profile.deleteAccount.deleting')
            : t('user.profile.deleteAccount.confirmBtn')}
        </BaseButton>
      </div>
    </>
  );

  return createPortal(
    isDesktop ? (
      <DialogWindow title={t('user.profile.deleteAccount.title')} onClose={cancel}>
        {content}
      </DialogWindow>
    ) : (
      <div
        ref={hostEl}
        className={c('sheet-host sheet-host--modal')}
        onClick={(e) => e.target === e.currentTarget && cancel()}
      >
        <BottomSheet title={t('user.profile.deleteAccount.title')} fitContent onClose={cancel}>
          {content}
        </BottomSheet>
      </div>
    ),
    document.body,
  );
}
