import { useTranslation } from 'react-i18next';

import { classes } from '@/core/web/classes';

import styles from './follow-switch.module.css';

const c = classes(styles);

/**
 * The drawing's "Follow the trails" (off: every leg straight), or the route step's "Save GPX track"
 * (`label`; off: the points alone).
 */
export function FollowSwitch({
  value,
  label,
  onChange,
  testId,
}: {
  value: boolean;
  label?: string;
  onChange: (value: boolean) => void;
  testId: string;
}) {
  const { t } = useTranslation('web');
  return (
    <button
      type="button"
      role="switch"
      className={c('switch')}
      aria-checked={value}
      aria-label={label ?? t('map.plan.follow.label')}
      data-testid={testId}
      onClick={() => onChange(!value)}
    >
      <span className={c('switch-thumb')} />
    </button>
  );
}
