import { act, renderHook, waitFor } from '@testing-library/react-native';

import { gpxCache } from '@/features/tours/data/services/gpx-cache';
import { loadGpxTrack } from '@/features/tours/data/services/gpx-track-service';
import type { Tour } from '@/features/tours/domain/entities/tour';
import { useRouteMetrics } from '@/features/tours/presentation/use-route-metrics';

jest.mock('@/features/tours/data/services/gpx-track-service', () => ({ loadGpxTrack: jest.fn() }));

const tour = (gpxFilepath: string | null) =>
  ({
    id: 't1',
    gpxFilepath,
    elevation: 2900,
    startPoint: null,
    endPoint: null,
    tourTypes: ['trailrunning'],
  }) as unknown as Tour;

const track: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [
          [7.8, 46.3, 1500],
          [7.81, 46.3, 1600],
        ],
      },
    },
  ],
};

describe('useRouteMetrics', () => {
  it('should say the track is loading until it arrives, then give its numbers', async () => {
    let arrive: (t: GeoJSON.FeatureCollection) => void = () => {};
    jest.mocked(loadGpxTrack).mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
    const { result } = await renderHook(() => useRouteMetrics(tour('u/run.gpx')));
    expect(result.current.loading).toBe(true);
    expect(result.current.metrics.distance).toBeNull();

    await act(async () => arrive(track));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.track).toBe(track);
    expect(result.current.metrics.ascent).toBe(100);
  });

  it('should show a track parsed before at once, never a spinner first', async () => {
    gpxCache.set('u/seen.gpx', track);
    jest.mocked(loadGpxTrack).mockResolvedValueOnce(track);
    const { result } = await renderHook(() => useRouteMetrics(tour('u/seen.gpx')));
    expect(result.current.loading).toBe(false);
    expect(result.current.track).toBe(track);
    expect(result.current.metrics.ascent).toBe(100);
  });

  it('should still load a parsed track without heights, which the terrain completes', async () => {
    const flat: GeoJSON.FeatureCollection = {
      ...track,
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [
              [7.8, 46.3],
              [7.81, 46.3],
            ],
          },
        },
      ],
    };
    gpxCache.set('u/drawn.gpx', flat);
    jest.mocked(loadGpxTrack).mockReturnValueOnce(new Promise(() => {}));
    const { result } = await renderHook(() => useRouteMetrics(tour('u/drawn.gpx')));
    expect(result.current.loading).toBe(true);
  });

  it('should stop loading when the track can’t be had (offline, never cached)', async () => {
    jest.mocked(loadGpxTrack).mockResolvedValueOnce(null);
    const { result } = await renderHook(() => useRouteMetrics(tour('u/gone.gpx')));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.track).toBeNull();
  });

  it('should never load for a tour without a track', async () => {
    jest.mocked(loadGpxTrack).mockClear();
    const { result } = await renderHook(() => useRouteMetrics(tour(null)));
    expect(result.current.loading).toBe(false);
    expect(loadGpxTrack).not.toHaveBeenCalled();
  });
});
