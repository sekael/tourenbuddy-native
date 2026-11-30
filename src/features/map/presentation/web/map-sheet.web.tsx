import { useTranslation } from 'react-i18next';

import { AdaptiveOverlay } from '@/core/web/adaptive-overlay.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { classes } from '@/core/web/classes';

import { MapLayersPanel } from './map-layers-panel.web';
import { MapLegend } from './map-legend.web';
import styles from './map-sheet.module.css';
import { useMapStore } from './map-store.web';

const c = classes(styles);

/**
 * The map button's sheet, as in the app (polish-web D5): the base maps and overlays as previews,
 * then the legend and the offline maps, each opening with a way back here.
 */
export function MapSheet({
  onClose,
  onOpenLegend,
  onOpenOffline,
}: {
  onClose: () => void;
  onOpenLegend: () => void;
  onOpenOffline: () => void;
}) {
  const { t } = useTranslation('web');
  const currentStyleIndex = useMapStore((s) => s.currentStyleIndex);
  const activeOverlays = useMapStore((s) => s.activeOverlays);
  return (
    <AdaptiveOverlay title={t('map.sheet.title')} onClose={onClose}>
      <div className={c('content on-light')}>
        <MapLayersPanel
          plain
          currentStyleIndex={currentStyleIndex}
          activeOverlays={activeOverlays}
          // A base map switches at once and the sheet stays: the previews show the choice.
          onSelectStyle={(index) => useMapStore.getState().setStyleIndex(index)}
          onToggleOverlay={(id) => useMapStore.getState().toggleOverlay(id)}
        />
        <div className="list-group" data-tour="map-sheet-rows">
          <button type="button" className="list-row" onClick={onOpenLegend}>
            <span className="list-row-icon" aria-hidden="true">
              <BaseIcon name="info" />
            </span>
            <span className="list-row-label">{t('map.legend.title')}</span>
            <BaseIcon name="chevron_right" className="list-row-chevron" />
          </button>
          <button type="button" className="list-row" onClick={onOpenOffline}>
            <span className="list-row-icon" aria-hidden="true">
              <BaseIcon name="download_for_offline" />
            </span>
            <span className="list-row-label">{t('map.overlay.offlineMap')}</span>
            <BaseIcon name="chevron_right" className="list-row-chevron" />
          </button>
        </div>
      </div>
    </AdaptiveOverlay>
  );
}

/** The legend from the map sheet, at full height, its way back to the sheet. */
export function MapLegendSheet({ onClose, onBack }: { onClose: () => void; onBack: () => void }) {
  const { t } = useTranslation('web');
  return (
    <AdaptiveOverlay title={t('map.legend.title')} onClose={onClose} showBack onBack={onBack}>
      <div className={c('content legend on-light')}>
        <MapLegend />
      </div>
    </AdaptiveOverlay>
  );
}
