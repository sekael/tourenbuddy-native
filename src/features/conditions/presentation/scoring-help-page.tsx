import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { IconName } from '@/core/adaptive/icons';
import { ContentRow, ListRow, ListSection } from '@/core/adaptive/list';
import { Page } from '@/core/adaptive/screen';
import { Text } from '@/core/adaptive/text';
import { space } from '@/core/theme/tokens';
import { TOUR_TYPE_ICONS } from '@/features/tours/data/models/tour-type';

import { verdictColor } from './conditions-section';
import { unbroken } from './factor-text';
import { scoringHelp } from './scoring-help-text';

/**
 * Profile → Help → "How recommendations work" (owner, 2026-12-19, O-21): the colour comes from the
 * worst factor, the score out of 100 within it, and what each factor weighs per activity.
 */
export function ScoringHelpPage({ onOpenLimits }: { onOpenLimits: () => void }) {
  const { t } = useTranslation();
  const { bands, groups } = scoringHelp(t);
  // Each part headed above its text, larger than it: as section titles they sat smaller than the
  // text (owner, 2026-12-21).
  const part = (title: string, text: string) => (
    <ContentRow>
      <View style={styles.part}>
        <Text variant="heading" role="heading" level={2}>
          {title}
        </Text>
        <Text>{unbroken(text)}</Text>
      </View>
    </ContentRow>
  );
  return (
    <Page title={t('conditions.score.help.title')}>
      <ListSection>
        <ContentRow>
          <Text>{unbroken(t('conditions.score.help.intro'))}</Text>
        </ContentRow>
      </ListSection>
      <ListSection>
        {part(t('conditions.score.help.statusTitle'), t('conditions.score.help.status'))}
      </ListSection>
      <ListSection>
        {part(t('conditions.score.help.scoreTitle'), t('conditions.score.help.score'))}
        {bands.map((band) => (
          <ListRow
            key={band.verdict}
            title={band.title}
            accent={verdictColor[band.verdict]}
            value={band.range}
          />
        ))}
        <ContentRow>
          <Text>{unbroken(t('conditions.score.help.example'))}</Text>
        </ContentRow>
      </ListSection>
      <ListSection>
        {part(t('conditions.score.help.weightsTitle'), t('conditions.score.help.weightsFooter'))}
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

const styles = StyleSheet.create({
  part: { gap: space.xs },
});
