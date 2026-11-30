import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { color } from '@/core/theme/tokens';
import { pointsApart } from '@/features/map/domain/camera-flight';
import type { LngLat } from '@/features/map/domain/entities/trail';

import { moveCalmly } from './frame-tour.web';
import styles from './my-location.module.css';
import { TOUR_LAYER_IDS } from './tours-marker-layer.web';

export type MyLocationState = 'off' | 'locating' | 'on';

/** How long the first fix may take before the user hears it wasn't found (user-location). */
export const FIRST_FIX_MS = 15_000;
/** Close enough to see the paths around: the map flies in this far, or stays closer. */
const LOCATE_ZOOM = 14;
/** The dot counts as the map's middle within a fingertip of it: the next press hides it. */
const CENTRED_PX = 44;
const ACCURACY = 'my-location-accuracy';

/**
 * The web map's "My location" (user-location), as the apps': the browser's position as a dot with
 * its accuracy. Off → find it (the browser asks for access the first time) and fly there; while
 * finding it, cancel; while shown, fly back when the map moved away, else hide it. Nothing leaves
 * the browser; leaving the page stops listening.
 */
export function useMyLocation(map: MapLibreMap | null, notify: (message: string) => void) {
  const { t } = useTranslation('web');
  const [state, setState] = useState<MyLocationState>('off');
  const [centred, setCentred] = useState(false);
  const live = useRef({
    state: 'off' as MyLocationState,
    watch: null as number | null,
    timer: null as ReturnType<typeof setTimeout> | null,
    at: null as LngLat | null,
    accuracy: 0,
    marker: null as maplibregl.Marker | null,
  });

  function set(next: MyLocationState) {
    live.current.state = next;
    setState(next);
  }

  function clear() {
    const l = live.current;
    if (l.watch !== null) navigator.geolocation.clearWatch(l.watch);
    if (l.timer) clearTimeout(l.timer);
    l.marker?.remove();
    Object.assign(l, { watch: null, timer: null, at: null, marker: null });
    if (map?.getLayer(ACCURACY)) map.removeLayer(ACCURACY);
    if (map?.getSource(ACCURACY)) map.removeSource(ACCURACY);
    setCentred(false);
    set('off');
  }

  /** The dot and its accuracy where the browser last put the user. */
  function draw() {
    const l = live.current;
    if (!map || !l.at) return;
    if (!l.marker) {
      const element = document.createElement('div');
      element.className = styles.dot!;
      element.setAttribute('aria-hidden', 'true');
      l.marker = new maplibregl.Marker({ element, anchor: 'center' }).setLngLat(l.at).addTo(map);
    } else l.marker.setLngLat(l.at);
    const data = accuracyCircle(l.at, l.accuracy);
    const source = map.getSource(ACCURACY) as GeoJSONSource | undefined;
    if (source) source.setData(data);
    else if (map.isStyleLoaded()) {
      map.addSource(ACCURACY, { type: 'geojson', data });
      map.addLayer(
        {
          id: ACCURACY,
          type: 'fill',
          source: ACCURACY,
          paint: {
            'fill-color': color.primary,
            'fill-opacity': 0.12,
            'fill-outline-color': color.primary,
          },
        },
        // Below the tours' markers when they are there, so the accuracy never tints them.
        TOUR_LAYER_IDS.find((id) => map.getLayer(id)),
      );
    }
  }

  function fly(at: LngLat) {
    if (map) moveCalmly(map, { center: at, zoom: Math.max(map.getZoom(), LOCATE_ZOOM) });
  }

  function measure() {
    const { at } = live.current;
    setCentred(
      !!map &&
        !!at &&
        pointsApart(at, map.getCenter().toArray() as LngLat, map.getZoom()) <= CENTRED_PX,
    );
  }

  function press() {
    const l = live.current;
    if (l.state === 'locating') return clear();
    if (l.state === 'on') {
      if (centred || !l.at) return clear();
      return fly(l.at);
    }
    if (!('geolocation' in navigator)) return notify(t('map.location.unsupported'));
    set('locating');
    l.timer = setTimeout(() => {
      clear();
      notify(t('map.location.notFound'));
    }, FIRST_FIX_MS);
    l.watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const first = l.state === 'locating';
        l.at = [coords.longitude, coords.latitude];
        l.accuracy = coords.accuracy;
        draw();
        measure();
        if (!first) return;
        if (l.timer) clearTimeout(l.timer);
        l.timer = null;
        set('on');
        fly(l.at);
      },
      (error) => {
        // A lost fix while shown keeps the last dot; no access, or none found yet, ends it.
        if (error.code !== error.PERMISSION_DENIED && l.state === 'on') return;
        clear();
        notify(
          t(
            error.code === error.PERMISSION_DENIED
              ? 'map.location.noAccess'
              : 'map.location.notFound',
          ),
        );
      },
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
  }

  // While shown: whether the map is on the dot, as it moves; the accuracy back after a base map
  // switch (a new style drops the layers, the dot is a marker and stays).
  useEffect(() => {
    if (!map || state !== 'on') return;
    const restyled = () => draw();
    measure();
    map.on('move', measure);
    map.on('style.load', restyled);
    return () => {
      map.off('move', measure);
      map.off('style.load', restyled);
    };
  }, [map, state]);

  // Leaving the map page (signing out) stops listening.
  useEffect(() => () => clear(), [map]);

  return { state, centred, press };
}

/** The accuracy as a ring of 48 points around `at`, `meters` out. */
function accuracyCircle([lng, lat]: LngLat, meters: number): GeoJSON.Feature<GeoJSON.Polygon> {
  const dLat = meters / 111_320;
  const dLng = dLat / Math.cos((lat * Math.PI) / 180);
  const ring = Array.from({ length: 49 }, (_, i) => {
    const a = (i / 48) * 2 * Math.PI;
    return [lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)];
  });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}
