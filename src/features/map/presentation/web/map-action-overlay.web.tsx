import { useTranslation } from 'react-i18next';

import { BaseIcon } from '@/core/web/base-icon.web';
import { BaseTooltip } from '@/core/web/base-tooltip.web';
import { classes } from '@/core/web/classes';

import styles from './map-action-overlay.module.css';
import { useMapStore } from './map-store.web';

const c = classes(styles);

/**
 * The map's controls around the tours capsule, as in the app (polish-web D5): search at the left,
 * the map button at the right, both frosted glass in the app's blue, and the compass while the map
 * is rotated. Inbox, feedback, contacts and profile moved to the navigation and Profile.
 */
export function MapActionOverlay({
  bearing = 0,
  visible,
  onOpenSearch,
  onOpenMapSheet,
  onResetBearing,
}: {
  bearing?: number;
  /** The row shows (no sheet or task covers the map). */
  visible: boolean;
  onOpenSearch: () => void;
  onOpenMapSheet: () => void;
  onResetBearing: () => void;
}) {
  const { t } = useTranslation('web');
  const isPickingLocation = useMapStore((s) => s.isPickingLocation);
  const isDrawingRegion = useMapStore((s) => s.isDrawingRegion);

  if (isPickingLocation || isDrawingRegion) return null;
  const showCompass = Math.abs(bearing) > 0.5;
  return (
    <>
      {showCompass && (
        <div className={c('compass-anchor')}>
          <BaseTooltip text={t('map.overlay.compassTooltip')}>
            <button
              type="button"
              className={c('round fab-glass')}
              aria-label={t('map.overlay.compassTooltip')}
              onClick={onResetBearing}
            >
              <BaseIcon
                name="explore"
                className={c('compass-icon')}
                style={{ transform: `rotate(${-bearing}deg)` }}
              />
            </button>
          </BaseTooltip>
        </div>
      )}
      {visible && (
        <>
          <div className={c('row-start')}>
            <BaseTooltip text={t('map.search.open')}>
              <button
                type="button"
                className={c('round fab-glass')}
                aria-label={t('map.search.open')}
                data-tour="open-search"
                onClick={onOpenSearch}
              >
                <BaseIcon name="search" />
              </button>
            </BaseTooltip>
          </div>
          <div className={c('row-end')}>
            <BaseTooltip text={t('map.sheet.open')}>
              <button
                type="button"
                className={c('round fab-glass')}
                aria-label={t('map.sheet.open')}
                data-tour="open-map-sheet"
                onClick={onOpenMapSheet}
              >
                <BaseIcon name="layers" />
              </button>
            </BaseTooltip>
          </div>
        </>
      )}
    </>
  );
}
