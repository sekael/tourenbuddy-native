import { useTranslation } from 'react-i18next';

import {
  BUG_REPORT_GITHUB_ISSUE_URL,
  FEEDBACK_EMAIL,
  FEEDBACK_GITHUB_ISSUE_URL,
} from '@/core/feedback';
import { createLogger } from '@/core/logging/logger';

import { AdaptiveOverlay } from './adaptive-overlay.web';
import { BaseButton } from './base-button.web';
import { classes } from './classes';
import { ErrorSnackbar } from './error-snackbar.web';
import styles from './feedback-sheet.module.css';
import { useSnackbar } from './use-snackbar.web';

const c = classes(styles);
const log = createLogger('feedback-sheet');

/** Feedback and bug reports: an email first, which needs no account (#91), or GitHub's issue templates in a new tab. */
export function FeedbackSheet({ onClose, onBack }: { onClose: () => void; onBack?: () => void }) {
  const { t } = useTranslation('web');
  const { snackbar, show, dismiss } = useSnackbar();

  /** Opens an issue template in a new tab; a blocked pop-up says where to write instead. */
  function openIssue(url: string) {
    log.info('Opening GitHub issue URL', url);
    if (window.open(url, '_blank') === null)
      show(t('core.feedback.sheet.errorOpening', { email: FEEDBACK_EMAIL }));
    else onClose();
  }

  return (
    <>
      <AdaptiveOverlay
        title={t('core.feedback.sheet.title')}
        onClose={onClose}
        showBack={!!onBack}
        onBack={onBack}
      >
        <div className={c('feedback-content')}>
          {/* An email first: it needs no account (#91). */}
          <BaseButton
            variant="primary"
            data-testid="feedback-email"
            onClick={() => window.location.assign(`mailto:${FEEDBACK_EMAIL}`)}
          >
            {t('core.feedback.sheet.emailBtn')}
          </BaseButton>
          <p className={c('hint')}>
            {t('core.feedback.sheet.emailHint')}{' '}
            <span className={c('email')}>{FEEDBACK_EMAIL}</span>
          </p>
          <p className={c('section-title')}>{t('core.feedback.sheet.githubSection')}</p>
          <BaseButton variant="secondary" onClick={() => openIssue(BUG_REPORT_GITHUB_ISSUE_URL)}>
            {t('core.feedback.sheet.openBugReport')}
          </BaseButton>
          {/* The issue form is public: a security problem goes by mail (SECURITY.md, #100). */}
          <p className={c('hint')}>
            {t('core.feedback.sheet.securityHint', { email: FEEDBACK_EMAIL })}
          </p>
          <BaseButton variant="text" onClick={() => openIssue(FEEDBACK_GITHUB_ISSUE_URL)}>
            {t('core.feedback.sheet.openIssue')}
          </BaseButton>
          <p className={c('hint')}>{t('core.feedback.sheet.githubHint')}</p>
        </div>
      </AdaptiveOverlay>
      <ErrorSnackbar message={snackbar.message} visible={snackbar.visible} onDismiss={dismiss} />
    </>
  );
}
