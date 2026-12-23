import { act, fireEvent, render, screen, within } from '@testing-library/react';

import '@/core/i18n';
import { MapLayersPanel } from '@/features/map/presentation/web/map-layers-panel.web';
import { MapLegend } from '@/features/map/presentation/web/map-legend.web';
import { useMapStore } from '@/features/map/presentation/web/map-store.web';

import { asRead } from '../../../../support/as-read';

beforeEach(() => useMapStore.setState({ activeOverlays: [] }));

describe('map layers panel (web)', () => {
  it('should group the overlays under the base maps: routes, then terrain', () => {
    const onToggleOverlay = jest.fn();
    render(
      <MapLayersPanel
        currentStyleIndex={0}
        activeOverlays={[]}
        onSelectStyle={jest.fn()}
        onToggleOverlay={onToggleOverlay}
      />,
    );

    const headings = screen.getAllByRole('heading').map((h) => h.textContent);
    expect(headings).toEqual(['Base map', 'Routes', 'Terrain']);
    const terrain = screen.getByRole('heading', { name: 'Terrain' }).parentElement!;
    fireEvent.click(within(terrain).getByRole('button', { name: 'Slope classes' }));
    expect(onToggleOverlay).toHaveBeenCalledWith('slope');
    const routes = screen.getByRole('heading', { name: 'Routes' }).parentElement!;
    expect(
      within(routes)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Hiking trails', 'Ski routes']);
  });
});

describe('map legend (web)', () => {
  it('should explain the slope classes only while that overlay is on', () => {
    render(<MapLegend />);
    expect(screen.queryByRole('heading', { name: 'Slope classes' })).toBeNull();

    act(() => useMapStore.setState({ activeOverlays: ['slope'] }));
    const section = screen.getByRole('region', { name: 'Slope classes' });
    expect(
      within(section)
        .getAllByRole('listitem')
        .map((li) => asRead(li.textContent ?? '')),
    ).toEqual(['30–35°', '35–40°', '40–45°', '45–50°', 'over 50°']);
  });
});
