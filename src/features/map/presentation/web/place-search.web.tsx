import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';

import { connectivity } from '@/core/offline/online';
import { AdaptiveOverlay } from '@/core/web/adaptive-overlay.web';
import { BaseIconButton } from '@/core/web/base-icon-button.web';
import { classes } from '@/core/web/classes';
import { SearchInput, type SearchInputHandle } from '@/core/web/search-input.web';
import { useMediaQuery } from '@/core/web/use-media-query.web';
import type { LocationResult } from '@/features/map/data/services/swisstopo-search-service';

import { LocationSearchResults } from './location-search-results.web';
import styles from './place-search.module.css';
import { useLocationSearch } from './use-location-search.web';

const c = classes(styles);

/**
 * The map's place search, as in the app (polish-web D5): places, huts and stops, the nearest of
 * same-named ones first. A pick closes the search and flies the map there, without a marker (only
 * the route step's search sets one).
 */
export function PlaceSearch({ map, onClose }: { map: MapLibreMap | null; onClose: () => void }) {
  'use no memo';
  const { t, i18n } = useTranslation('web');
  const online = useStore(connectivity, (s) => s.online);
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const input = useRef<SearchInputHandle>(null);
  const { state: search } = useLocationSearch({
    locale: () => i18n.language,
    role: () => undefined,
    origin: () => map && { center: map.getCenter(), zoom: map.getZoom() },
  });

  useEffect(() => input.current?.focus(), []);

  function choose(result: LocationResult | undefined) {
    if (!result) return;
    onClose();
    if (!map) return;
    const camera = {
      center: [result.lng, result.lat] as [number, number],
      zoom: Math.max(result.zoom, 13),
    };
    if (reducedMotion) map.jumpTo(camera);
    else map.flyTo({ ...camera, speed: 1.6 });
  }

  return (
    <AdaptiveOverlay title={t('map.search.title')} onClose={onClose}>
      <div className={c('place-search')}>
        {online ? (
          <SearchInput
            ref={input}
            value={search.query}
            onChange={(q) => (search.query = q)}
            className={c('field')}
            placeholder={t('map.search.placeholder')}
            label={t('tours.picker.search.label')}
            onEnter={() => choose(search.results[0])}
            onEscape={onClose}
            data-testid="place-search-input"
          >
            {search.query && (
              <BaseIconButton
                name="close"
                size="sm"
                label={t('tours.picker.search.clear')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  search.query = '';
                  input.current?.focus();
                }}
              />
            )}
          </SearchInput>
        ) : (
          <p className={c('hint')}>{t('offline.actionUnavailable')}</p>
        )}
        {online && search.listOpen ? (
          <LocationSearchResults
            results={search.results}
            failed={search.failed}
            onChoose={choose}
          />
        ) : (
          online && <p className={c('hint')}>{t('map.search.hint')}</p>
        )}
      </div>
    </AdaptiveOverlay>
  );
}
