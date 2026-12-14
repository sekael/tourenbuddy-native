const loadStore = () => {
  let store!: typeof import('@/features/map/presentation/web/map-store.web').useMapStore;
  jest.isolateModules(() => {
    store = require('@/features/map/presentation/web/map-store.web').useMapStore;
  });
  return store;
};

describe('web map store: the base map kept in the browser', () => {
  beforeEach(() => localStorage.clear());

  it('should open on the base map chosen last time', () => {
    loadStore().getState().setStyleIndex(1);

    expect(loadStore().getState().currentStyleIndex).toBe(1);
  });

  it.each(['7', '-1', '1.5', 'classic'])(
    'should open on the default base map for a stored %p',
    (stored) => {
      localStorage.setItem('tb.map.style', stored);

      expect(loadStore().getState().currentStyleIndex).toBe(0);
    },
  );
});
