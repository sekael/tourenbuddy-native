import { putCached } from '@/core/offline/entity-cache';
import { useMapStore } from '@/features/map/presentation/stores/map-store';

jest.mock('@/core/offline/entity-cache', () => {
  const store = new Map<string, unknown>();
  return {
    getCached: jest.fn(async (key: string) => store.get(key)),
    putCached: jest.fn(async (key: string, value: unknown) => void store.set(key, value)),
  };
});

const fresh = () => useMapStore.setState({ styleIndex: 0, overlays: [] });

describe('map store: the layers kept on the device', () => {
  beforeEach(fresh);

  it('should bring back the base map and overlays the device last showed', async () => {
    useMapStore.getState().setStyleIndex(1);
    useMapStore.getState().toggleOverlay('slope');
    fresh();

    await useMapStore.getState().restoreLayers();
    expect(useMapStore.getState()).toMatchObject({ styleIndex: 1, overlays: ['slope'] });
  });

  it.each([7, -1, 0.5, 'classic', null])(
    'should keep the default base map for a stored %p this build does not have',
    async (stored) => {
      await putCached('map-style:device', stored);

      await useMapStore.getState().restoreLayers();
      expect(useMapStore.getState().styleIndex).toBe(0);
    },
  );
});
