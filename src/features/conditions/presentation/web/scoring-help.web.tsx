import { useTranslation } from 'react-i18next';

import { BaseButton } from '@/core/web/base-button.web';
import { classes } from '@/core/web/classes';

import { unbroken } from '../factor-text';
import { scoringHelp } from '../scoring-help-text';
import styles from './conditions.module.css';

const c = classes(styles);

/**
 * Profile → Help → "How recommendations work" on the web (owner, 2026-12-19, O-21), as the app's
 * page: the colour from the worst factor, the score within it, the weights per activity.
 */
export function ScoringHelpSection({ onOpenLimits }: { onOpenLimits: () => void }) {
  const { t } = useTranslation();
  const { bands, groups } = scoringHelp(t);
  return (
    <div className={c('help')}>
      <p className={c('row-title')}>{unbroken(t('conditions.score.help.intro'))}</p>
      <h3 className={c('help-heading')}>{t('conditions.score.help.statusTitle')}</h3>
      <p className={c('row-title')}>{unbroken(t('conditions.score.help.status'))}</p>
      <h3 className={c('help-heading')}>{t('conditions.score.help.scoreTitle')}</h3>
      <p className={c('row-title')}>{unbroken(t('conditions.score.help.score'))}</p>
      <ul className={c('rows')}>
        {bands.map((band) => (
          <li key={band.verdict} className={c('status verdict-head', `status--${band.verdict}`)}>
            <span className={c('row-title')}>{band.title}</span>
            <span className={c('row-detail')}>{band.range}</span>
          </li>
        ))}
      </ul>
      <p className={c('row-title')}>{unbroken(t('conditions.score.help.example'))}</p>
      <h3 className={c('help-heading')}>{t('conditions.score.help.weightsTitle')}</h3>
      <p className={c('row-title')}>{unbroken(t('conditions.score.help.weightsFooter'))}</p>
      <ul className={c('rows')}>
        {groups.map((group) => (
          <li key={group.types[0]}>
            <p className={c('row-title row-title--verdict')}>{group.activities}</p>
            <p className={c('row-detail')}>{group.weights}</p>
          </li>
        ))}
      </ul>
      <BaseButton variant="secondary" onClick={onOpenLimits}>
        {t('conditions.limits.title')}
      </BaseButton>
      <p className={c('row-detail')}>{t('conditions.disclaimer')}</p>
    </div>
  );
}
