import { useTranslation } from 'react-i18next';

import type { IconName } from '@/core/adaptive/icons';
import { ContentRow, ListRow, ListSection } from '@/core/adaptive/list';
import { Page } from '@/core/adaptive/screen';
import { Text } from '@/core/adaptive/text';
import { TOUR_TYPE_ICONS } from '@/features/tours/data/models/tour-type';

import { verdictColor } from './conditions-section';
import { scoringHelp } from './scoring-help-text';

/**
 * Profile → Help → "How recommendations work" (owner, 2026-12-19, O-21): the colour comes from the
 * worst factor, the score out of 100 within it, and what each factor weighs per activity.
 */
export function ScoringHelpPage({ onOpenLimits }: { onOpenLimits: () => void }) {
  const { t } = useTranslation();
  const { bands, groups } = scoringHelp(t);
  return (
    <Page title={t('conditions.score.help.title')}>
      <ListSection>
        <ContentRow>
          <Text>{t('conditions.score.help.intro')}</Text>
        </ContentRow>
      </ListSection>
      <ListSection title={t('conditions.score.help.statusTitle')}>
        <ContentRow>
          <Text>{t('conditions.score.help.status')}</Text>
        </ContentRow>
      </ListSection>
      <ListSection
        title={t('conditions.score.help.scoreTitle')}
        footer={t('conditions.score.help.example')}
      >
        <ContentRow>
          <Text>{t('conditions.score.help.score')}</Text>
        </ContentRow>
        {bands.map((band) => (
          <ListRow
            key={band.verdict}
            title={band.title}
            accent={verdictColor[band.verdict]}
            value={band.range}
          />
        ))}
      </ListSection>
      <ListSection
        title={t('conditions.score.help.weightsTitle')}
        footer={t('conditions.score.help.weightsFooter')}
      >
        {groups.map((group) => (
          <ListRow
            key={group.types[0]}
            title={group.activities}
            subtitle={group.weights}
            icon={TOUR_TYPE_ICONS[group.types[0]!] as IconName}
          />
        ))}
      </ListSection>
      <ListSection footer={t('conditions.disclaimer')}>
        <ListRow title={t('conditions.limits.title')} icon="tune" onPress={onOpenLimits} />
      </ListSection>
    </Page>
  );
}
