import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { ListRow, ListSection } from '@/core/adaptive/list';
import { Page, Screen } from '@/core/adaptive/screen';
import { color } from '@/core/theme/tokens';
import { SLOPE_CLASSES } from '@/features/map/data/trail-overlays';
import {
  TOUR_TYPE_COLORS,
  TOUR_TYPE_I18N_KEYS,
  type TourType,
} from '@/features/tours/data/models/tour-type';

import { FALLBACK_COLOR } from './marker-palette';
import { useMapStore } from './stores/map-store';

/**
 * What the map's markers mean (map-integration "Legend"): one row per marker colour, named by the
 * activities wearing it (derived from the palette, so a palette change cannot leave it behind),
 * then the badges and the cluster, then the slope classes in their tiles' colours while that
 * overlay is on (owner, 2026-12-14).
 */
/**
 * The legend as a sheet of its own over the map layers (owner, 2026-11-18): it opens at full height
 * at once, so it never shows half drawn while a smaller sheet grows; closing it returns to the layers.
 */
export function LegendSheet() {
  return (
    <Screen>
      <LegendPage onClose={() => router.back()} />
    </Screen>
  );
}

function LegendPage({ onClose }: { onClose?: () => void }) {
  const { t } = useTranslation();
  const slope = useMapStore((s) => s.overlays.includes('slope'));
  const byColour = new Map<string, TourType[]>();
  for (const [type, colour] of Object.entries(TOUR_TYPE_COLORS) as [TourType, string][]) {
    byColour.set(colour, [...(byColour.get(colour) ?? []), type]);
  }
  return (
    <Page title={t('map.legend.title')} onClose={onClose}>
      <ListSection>
        {[...byColour].map(([colour, types]) => (
          <ListRow
            key={colour}
            title={types
              .map((type) => t(`tours.type.${TOUR_TYPE_I18N_KEYS[type]}` as 'tours.type.hiking'))
              .join(', ')}
            icon="circle"
            iconColor={colour}
          />
        ))}
        <ListRow
          title={t('map.legend.multi')}
          icon="timeline"
          iconColor={TOUR_TYPE_COLORS.skitour}
        />
        <ListRow title={t('map.legend.none')} icon="circle" iconColor={FALLBACK_COLOR} />
      </ListSection>
      <ListSection>
        <ListRow title={t('map.legend.done')} icon="check_circle" iconColor={color.success} />
        <ListRow title={t('map.legend.friend')} icon="group" />
        <ListRow title={t('map.legend.linked')} icon="link" />
        <ListRow title={t('map.legend.cluster')} icon="layers" />
        <ListRow title={t('map.legend.chain')} icon="timeline" />
      </ListSection>
      {/* Squares, as areas, apart from the markers' round dots. */}
      {slope ? (
        <ListSection title={t('map.legend.slope.title')}>
          {SLOPE_CLASSES.map((slopeClass) => (
            <ListRow
              key={slopeClass.from}
              title={
                slopeClass.to == null
                  ? t('map.legend.slope.over', { from: slopeClass.from })
                  : t('map.legend.slope.range', { from: slopeClass.from, to: slopeClass.to })
              }
              icon="square"
              iconColor={slopeClass.color}
            />
          ))}
        </ListSection>
      ) : null}
    </Page>
  );
}
