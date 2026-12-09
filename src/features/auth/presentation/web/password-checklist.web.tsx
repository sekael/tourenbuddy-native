import { useTranslation } from 'react-i18next';

import { BaseIcon } from '@/core/web/base-icon.web';
import { classes } from '@/core/web/classes';

import { PASSWORD_MIN_LENGTH, passwordChecks, type PasswordCheck } from '../../domain/credentials';
import styles from './password-checklist.module.css';

const c = classes(styles);
const CHECKS: PasswordCheck[] = ['length', 'letters', 'digit', 'symbol'];

/**
 * A new password's rules, each ticked as soon as it holds (#79), as the app's `PasswordChecklist`:
 * what is still missing shows while typing, not as an error after the click.
 */
export function PasswordChecklist({ password }: { password: string }) {
  const { t } = useTranslation();
  const checks = passwordChecks(password);
  return (
    <ul className={c('checklist')}>
      {CHECKS.map((check) => (
        <li key={check} className={c('check', { met: checks[check] })}>
          <BaseIcon name={checks[check] ? 'check_circle' : 'radio_button_unchecked'} size="sm" />
          {t(`auth.password.checks.${check}`, { min: PASSWORD_MIN_LENGTH })}
          <span className="visually-hidden">
            {`: ${checks[check] ? t('auth.password.checkMet') : t('auth.password.checkOpen')}`}
          </span>
        </li>
      ))}
    </ul>
  );
}
