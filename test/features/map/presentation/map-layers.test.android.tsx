import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import '@/core/i18n';
import { LegendSheet } from '@/features/map/presentation/legend-page';
import { MapLayersSheet } from '@/features/map/presentation/map-layers-sheet';
import { useMapStore } from '@/features/map/presentation/stores/map-store';

import { asShown } from '../../../support/as-read';

beforeEach(() => useMapStore.setState({ overlays: [] }));

describe('map layers sheet (Material)', () => {
  it('should group the overlays under the base maps: routes, then terrain', async () => {
    await render(<MapLayersSheet />);

    const names = screen
      .getAllByRole('heading')
      .map((h) => h.props.children)
      .filter((name) => ['Base map', 'Routes', 'Terrain'].includes(name));
    expect(names).toEqual(['Base map', 'Routes', 'Terrain']);

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Slope classes' }));
    expect(useMapStore.getState().overlays).toEqual(['slope']);
  });

  it('should give every tile one width, however long its name', async () => {
    await render(<MapLayersSheet />);

    const tiles = [...screen.getAllByRole('radio'), ...screen.getAllByRole('checkbox')];
    expect(tiles).toHaveLength(5);
    const widths = new Set(tiles.map((tile) => StyleSheet.flatten(tile.props.style).width));
    expect(widths.size).toBe(1);
  });
});

describe('legend (Material)', () => {
  it('should explain the slope classes only while that overlay is on', async () => {
    await render(<LegendSheet />);
    expect(screen.queryByText('Slope classes')).toBeNull();
    expect(screen.queryByText('over 50°')).toBeNull();

    await act(() => useMapStore.setState({ overlays: ['slope'] }));
    expect(screen.getByText('Slope classes')).toBeOnTheScreen();
    for (const name of ['30–35°', '35–40°', '40–45°', '45–50°', 'over 50°'].map(asShown)) {
      expect(screen.getByText(name)).toBeOnTheScreen();
    }

    await act(() => useMapStore.setState({ overlays: ['hiking', 'ski'] }));
    expect(screen.queryByText('Slope classes')).toBeNull();
  });
});
