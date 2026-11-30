import { render, screen } from '@testing-library/react';

import '@/core/i18n';
import { MapActionOverlay } from '@/features/map/presentation/web/map-action-overlay.web';
import { useMapStore } from '@/features/map/presentation/web/map-store.web';

const renderRow = (props: { visible: boolean; bearing?: number }) =>
  render(
    <MapActionOverlay
      {...props}
      onOpenSearch={jest.fn()}
      onOpenMapSheet={jest.fn()}
      onResetBearing={jest.fn()}
    >
      <div data-testid="capsule" />
    </MapActionOverlay>,
  );

beforeEach(() => useMapStore.setState({ isPickingLocation: false, isDrawingRegion: false }));

describe('the map control row (polish-web D5, D10)', () => {
  it('should keep the capsule between search and the map button', async () => {
    renderRow({ visible: true });

    const [search, capsule, map] = [
      screen.getByRole('button', { name: 'Search places' }),
      screen.getByTestId('capsule'),
      screen.getByRole('button', { name: 'Map' }),
    ];
    expect(search.compareDocumentPosition(capsule) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(capsule.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('should keep the capsule while a sheet hides the round buttons', () => {
    renderRow({ visible: false });

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTestId('capsule')).toBeTruthy();
  });

  it('should hide the round buttons and the compass, not the capsule, while picking a point', () => {
    useMapStore.setState({ isPickingLocation: true });

    renderRow({ visible: true, bearing: 30 });

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTestId('capsule')).toBeTruthy();
  });
});
