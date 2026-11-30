import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Map as MapLibreMap } from 'maplibre-gl';

import '@/core/i18n';
import { connectivity } from '@/core/offline/online';
import type { LocationResult } from '@/features/map/data/services/swisstopo-search-service';
import { PlaceSearch } from '@/features/map/presentation/web/place-search.web';

const mockSearchLocations = jest.fn();
jest.mock('@/features/map/data/services/swisstopo-search-service', () => ({
  ...jest.requireActual('@/features/map/data/services/swisstopo-search-service'),
  searchLocations: (...args: unknown[]) => mockSearchLocations(...args),
}));

// The sheet around it is not under test (and measures itself with ResizeObserver, absent here).
jest.mock('@/core/web/adaptive-overlay.web', () => ({
  AdaptiveOverlay: ({ children }: { children: unknown }) => children,
}));

const place = (name: string, zoom: number): LocationResult => ({
  name,
  kind: 'Alpiner Gipfel',
  region: 'Wimmis (BE)',
  origin: 'gazetteer',
  objectclass: null,
  lng: 7.6,
  lat: 46.7,
  zoom,
});

function fakeMap() {
  return {
    getCenter: () => ({ lng: 7.5, lat: 46.8 }),
    getZoom: () => 9,
    flyTo: jest.fn(),
    jumpTo: jest.fn(),
  };
}

/** The field itself (the test id sits on the search's wrapper). */
const field = () => screen.getByTestId('place-search-input').querySelector('input')!;

async function searchAndPick(query: string) {
  fireEvent.change(field(), { target: { value: query } });
  await waitFor(() => expect(mockSearchLocations).toHaveBeenCalled());
  await waitFor(() => expect(screen.getAllByText(/Niesen/).length).toBeGreaterThan(0));
  await act(async () => fireEvent.keyDown(field(), { key: 'Enter' }));
}

beforeEach(() => {
  mockSearchLocations.mockReset();
  connectivity.setState({ online: true });
});

describe('Place search on the map (web, polish-web D5)', () => {
  it('should close and fly to a picked summit no closer than zoom 13, without a marker', async () => {
    mockSearchLocations.mockResolvedValue([place('Niesen', 10)]);
    const map = fakeMap();
    const onClose = jest.fn();
    render(<PlaceSearch map={map as unknown as MapLibreMap} onClose={onClose} />);

    await searchAndPick('Niesen');

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(map.flyTo).toHaveBeenCalledWith(
      expect.objectContaining({ center: [7.6, 46.7], zoom: 13 }),
    );
  });

  it('should keep a result that is closer already (an address)', async () => {
    mockSearchLocations.mockResolvedValue([place('Niesen Kulm', 17)]);
    const map = fakeMap();
    render(<PlaceSearch map={map as unknown as MapLibreMap} onClose={jest.fn()} />);

    await searchAndPick('Niesen Kulm');

    expect(map.flyTo).toHaveBeenCalledWith(expect.objectContaining({ zoom: 17 }));
  });

  it('should say a failed search, not show an empty list', async () => {
    mockSearchLocations.mockRejectedValue(new Error('network'));
    render(<PlaceSearch map={fakeMap() as unknown as MapLibreMap} onClose={jest.fn()} />);

    fireEvent.change(field(), { target: { value: 'Niesen' } });

    await waitFor(() => expect(screen.getByText(/Search unavailable/)).toBeTruthy());
    expect(screen.queryByRole('option')).toBeNull();
  });

  it('should offer no field while offline, and say why', async () => {
    connectivity.setState({ online: false });
    render(<PlaceSearch map={fakeMap() as unknown as MapLibreMap} onClose={jest.fn()} />);

    expect(screen.queryByTestId('place-search-input')).toBeNull();
    expect(screen.getByText("This action isn't available offline")).toBeTruthy();
  });
});
