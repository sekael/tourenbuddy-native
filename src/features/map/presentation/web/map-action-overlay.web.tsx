import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { BaseIcon } from '@/core/web/base-icon.web';
import { BaseTooltip } from '@/core/web/base-tooltip.web';
import { classes } from '@/core/web/classes';

import styles from './map-action-overlay.module.css';
import { useMapStore } from './map-store.web';
import type { MyLocationState } from './use-my-location.web';

const c = classes(styles);

/**
 * The map's control row, as in the app (polish-web D5): search, the tours capsule (`children`) and
 * the map button, frosted glass in the app's blue; "My location" above the map button, and the
 * compass above it while the map is rotated. A
 * phone spreads the row to the screen's edges for the thumbs; a wider window keeps the three
 * together in one group, in reach of each other (owner, 2026-11-30).
 */
export function MapActionOverlay({
  bearing = 0,
  visible,
  children,
  onOpenSearch,
  onOpenMapSheet,
  onResetBearing,
  locate,
}: {
  bearing?: number;
  /** The round buttons show (no sheet or task covers the map). */
  visible: boolean;
  /** The tours capsule, between the two; it shows and hides on its own. */
  children?: ReactNode;
  onOpenSearch: () => void;
  onOpenMapSheet: () => void;
  onResetBearing: () => void;
  /** My location (user-location): its state, whether the map is on the dot, and the press. */
  locate?: { state: MyLocationState; centred: boolean; onPress: () => void };
}) {
  const { t } = useTranslation('web');
  const isPickingLocation = useMapStore((s) => s.isPickingLocation);
  const isDrawingRegion = useMapStore((s) => s.isDrawingRegion);

  const showRound = visible && !isPickingLocation && !isDrawingRegion;
  const showCompass = !isPickingLocation && !isDrawingRegion && Math.abs(bearing) > 0.5;
  return (
    <>
      <div className={c('row')}>
        <div className={c('row-start')}>
          {showRound && (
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
          )}
        </div>
        {children}
        <div className={c('row-end')}>
          {(showCompass || (locate && showRound)) && (
            <div className={c('compass-anchor')}>
              {showCompass && (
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
              )}
              {/* My location right above the map button, as the apps keep it. */}
              {locate && showRound && (
                <BaseTooltip text={t('map.location.label')}>
                  <button
                    type="button"
                    className={c('round', locate.centred ? 'locate-fab--on' : 'fab-glass', {
                      'locate-fab--locating': locate.state === 'locating',
                    })}
                    aria-label={t('map.location.label')}
                    aria-pressed={locate.state !== 'off'}
                    aria-busy={locate.state === 'locating'}
                    data-testid="locate-fab"
                    onClick={locate.onPress}
                  >
                    <BaseIcon name={locate.state === 'on' ? 'my_location' : 'location_searching'} />
                  </button>
                </BaseTooltip>
              )}
            </div>
          )}
          {showRound && (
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
          )}
        </div>
      </div>
    </>
  );
}
