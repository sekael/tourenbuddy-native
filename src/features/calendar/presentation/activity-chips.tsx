import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/core/adaptive/icon';
import type { IconName } from '@/core/adaptive/icons';
import { Text } from '@/core/adaptive/text';
import { color, radius, space } from '@/core/theme/tokens';
import {
  TOUR_TYPE_COLORS,
  TOUR_TYPE_I18N_KEYS,
  TOUR_TYPE_ICONS,
  type TourType,
} from '@/features/tours/data/models/tour-type';

/**
 * What someone would like to do on a free day (#34), read only: each activity's glyph in its
 * colour and its name, as the pills that picked them look, without their frame.
 */
export function ActivityChips({ types }: { types: readonly TourType[] }) {
  const { t } = useTranslation();
  const labels = types.map((type) =>
    t(`tours.type.${TOUR_TYPE_I18N_KEYS[type]}` as 'tours.type.hiking'),
  );
  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityLabel={t('calendar.availability.wouldLike', { types: labels.join(', ') })}
    >
      {types.map((type, i) => (
        <View key={type} style={styles.chip}>
          <Icon name={TOUR_TYPE_ICONS[type] as IconName} size={16} color={TOUR_TYPE_COLORS[type]} />
          <Text variant="caption" numberOfLines={1}>
            {labels[i]}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, paddingVertical: space.xxs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xxs,
    paddingHorizontal: space.sm,
    paddingVertical: space.xxs,
    borderRadius: radius.pill,
    backgroundColor: color.surfaceVariant,
  },
});
