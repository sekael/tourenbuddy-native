import type { Map as MapLibreMap } from 'maplibre-gl';

import { TRAIL_OVERLAYS } from '@/features/map/data/trail-overlays';
import { createTrailLayers } from '@/features/map/presentation/web/trail-layers.web';

// maplibre-gl ships an ES module alone, which Jest can't load; the stack never touches it.
jest.mock('maplibre-gl', () => ({}), { virtual: true });

/** Just enough of a GL JS map to record the stack `setup` builds. */
function fakeMap() {
  const layers: {
    id: string;
    paint?: Record<string, unknown>;
    layout?: Record<string, unknown>;
  }[] = [];
  const map = {
    on: jest.fn(),
    getCanvas: () => ({ style: {} }),
    addSource: jest.fn(),
    addLayer: jest.fn((layer) => void layers.push(layer)),
    getLayer: (id: string) => layers.find((l) => l.id === id),
    setLayoutProperty: jest.fn((id: string, key: string, value: unknown) => {
      const layer = layers.find((l) => l.id === id)!;
      layer.layout = { ...layer.layout, [key]: value };
    }),
    setPaintProperty: jest.fn((id: string, key: string, value: unknown) => {
      const layer = layers.find((l) => l.id === id)!;
      layer.paint = { ...layer.paint, [key]: value };
    }),
  };
  return { map: map as unknown as MapLibreMap, layers };
}

const overlayIds = (layers: { id: string }[]) =>
  layers.map((l) => l.id).filter((id) => id.startsWith('trail-overlay-'));

describe('web map trail layers', () => {
  it('should draw every overlay, the slope classes under the trails', () => {
    const { map, layers } = fakeMap();
    createTrailLayers(map).setup({ active: ['slope'], lang: 'de', card: null });

    // The web map once left the slope layer out: a new overlay must reach this stack too (#87).
    expect(overlayIds(layers).sort()).toEqual(
      TRAIL_OVERLAYS.map((o) => `trail-overlay-${o.id}`).sort(),
    );
    expect(overlayIds(layers)).toEqual([
      'trail-overlay-slope',
      'trail-overlay-hiking',
      'trail-overlay-ski',
    ]);
    expect(layers.find((l) => l.id === 'trail-overlay-slope')).toMatchObject({
      layout: { visibility: 'visible' },
      paint: { 'raster-opacity': 0.45 },
    });
  });

  it('should keep the slope classes see-through when dimmed and restored', () => {
    const { map, layers } = fakeMap();
    const trails = createTrailLayers(map);
    trails.setup({ active: [], lang: 'de', card: null });
    const slope = () => layers.find((l) => l.id === 'trail-overlay-slope')!;

    trails.setVisible(['slope']);
    expect(slope().layout).toMatchObject({ visibility: 'visible' });
    trails.setDimmed(true);
    expect(slope().paint).toMatchObject({ 'raster-opacity': 0.45 * 0.4 });
    trails.setDimmed(false);
    expect(slope().paint).toMatchObject({ 'raster-opacity': 0.45 });
  });
});
