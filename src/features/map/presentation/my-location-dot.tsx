import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';

import { color } from '@/core/theme/tokens';

import { metersPerPixel } from './leg-router';
import { useMapStore } from './stores/map-store';

/** The dot, its white ring and the soft halo around them, in points. */
const DOT = 7;
const RING = 3;
const HALO = 20;

/**
 * The user's own position on the map (user-location), as the web draws it: a blue dot in a white
 * ring with a soft shadow, a faint halo so it never reads as a tour's marker, and around it how
 * far off the fix may be, in true metres at every zoom. Drawn while shown, in every mode.
 */
export function MyLocationDot() {
  const at = useMapStore((s) => (s.myLocation === 'on' ? s.myPosition : null));
  const accuracy = useMapStore((s) => s.myAccuracy);
  if (!at) return null;
  // Points per metre double with each zoom level: exact as an exponential interpolation.
  const radius0 = accuracy / metersPerPixel(at[1], 0);

  return (
    <GeoJSONSource
      id="my-location"
      data={{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: at } }}
    >
      <Layer
        id="my-location-accuracy"
        type="circle"
        paint={{
          'circle-radius': [
            'interpolate',
            ['exponential', 2],
            ['zoom'],
            0,
            radius0,
            22,
            radius0 * 2 ** 22,
          ],
          'circle-color': color.areaFill,
          'circle-stroke-width': 1,
          'circle-stroke-color': color.primary,
          'circle-stroke-opacity': 0.35,
          'circle-pitch-alignment': 'map',
        }}
      />
      <Layer
        id="my-location-halo"
        type="circle"
        paint={{ 'circle-radius': HALO, 'circle-color': color.areaFill }}
      />
      <Layer
        id="my-location-shadow"
        type="circle"
        paint={{
          'circle-radius': DOT + RING + 2,
          'circle-color': color.dotShadow,
          'circle-blur': 0.6,
          'circle-translate': [0, 1],
        }}
      />
      <Layer
        id="my-location-dot"
        type="circle"
        paint={{
          'circle-radius': DOT,
          'circle-color': color.primary,
          'circle-stroke-width': RING,
          'circle-stroke-color': color.onPrimary,
        }}
      />
    </GeoJSONSource>
  );
}
