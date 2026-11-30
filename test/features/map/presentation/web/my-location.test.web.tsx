import { act, renderHook } from '@testing-library/react';

import '@/core/i18n';
import type { LngLat } from '@/features/map/domain/entities/trail';
import { FIRST_FIX_MS, useMyLocation } from '@/features/map/presentation/web/use-my-location.web';

// maplibre-gl ships an ES module alone, which Jest can't load: a marker that records where it is.
const markers: { at: LngLat | null; removed: boolean }[] = [];
jest.mock(
  'maplibre-gl',
  () => ({
    Marker: class {
      state = { at: null as LngLat | null, removed: false };
      constructor() {
        markers.push(this.state);
      }
      setLngLat(at: LngLat) {
        this.state.at = at;
        return this;
      }
      addTo() {
        return this;
      }
      remove() {
        this.state.removed = true;
      }
    },
  }),
  { virtual: true },
);

const LAUTERBRUNNEN: LngLat = [7.909, 46.5935];
const BERN: LngLat = [7.4474, 46.948];

/** A map at `center` and `zoom` that moves where it is flown, and keeps its layers by id. */
function fakeMap(center: LngLat = [8.2, 46.8], zoom = 7) {
  const layers = new Set<string>();
  const sources = new Map<string, { data: unknown }>();
  const handlers: Record<string, Set<() => void>> = {};
  const view = { center, zoom };
  const moved = (to: { center?: LngLat; zoom?: number }) => {
    Object.assign(view, to);
    handlers.move?.forEach((h) => h());
  };
  return {
    view,
    layers,
    fire: (event: string) => handlers[event]?.forEach((h) => h()),
    getCenter: () => ({ toArray: () => view.center }),
    getZoom: () => view.zoom,
    getContainer: () => ({ clientWidth: 400, clientHeight: 800 }),
    project: () => ({ x: 10_000, y: 10_000 }),
    easeTo: jest.fn(moved),
    flyTo: jest.fn(moved),
    jumpTo: moved,
    on: (event: string, h: () => void) => (handlers[event] ??= new Set()).add(h),
    off: (event: string, h: () => void) => handlers[event]?.delete(h),
    isStyleLoaded: () => true,
    getLayer: (id: string) => (layers.has(id) ? {} : undefined),
    addLayer: ({ id }: { id: string }) => layers.add(id),
    removeLayer: (id: string) => layers.delete(id),
    getSource: (id: string) =>
      sources.has(id) ? { setData: (data: unknown) => sources.set(id, { data }) } : undefined,
    addSource: (id: string, { data }: { data: unknown }) => sources.set(id, { data }),
    removeSource: (id: string) => sources.delete(id),
    /** A base map switch: the style's layers and sources are gone. */
    restyle() {
      layers.clear();
      sources.clear();
      this.fire('style.load');
    },
  };
}

type Success = (p: { coords: { longitude: number; latitude: number; accuracy: number } }) => void;
type Failure = (e: { code: number; PERMISSION_DENIED: 1 }) => void;
const browser = {
  success: null as Success | null,
  failure: null as Failure | null,
  watchPosition: jest.fn((ok: Success, fail: Failure) => {
    browser.success = ok;
    browser.failure = fail;
    return 7;
  }),
  clearWatch: jest.fn(),
};
Object.defineProperty(navigator, 'geolocation', { value: browser, configurable: true });

const at = ([longitude, latitude]: LngLat) => ({ coords: { longitude, latitude, accuracy: 30 } });

function locate(map = fakeMap()) {
  const notify = jest.fn();
  const hook = renderHook(() => useMyLocation(map as never, notify));
  const press = () => act(() => hook.result.current.press());
  return { map, notify, hook, press, now: () => hook.result.current };
}

beforeEach(() => {
  markers.length = 0;
  browser.watchPosition.mockClear();
  browser.clearWatch.mockClear();
});
afterEach(() => jest.useRealTimers());

describe('my location on the web map', () => {
  it('should show the dot with its accuracy and fly there at about zoom 14', () => {
    const { map, press, now } = locate();

    press();
    expect(now().state).toBe('locating');
    act(() => browser.success!(at(LAUTERBRUNNEN)));

    expect(now().state).toBe('on');
    expect(markers[0]).toEqual({ at: LAUTERBRUNNEN, removed: false });
    expect(map.layers.has('my-location-accuracy')).toBe(true);
    expect(map.flyTo).toHaveBeenCalledWith(
      expect.objectContaining({ center: LAUTERBRUNNEN, zoom: 14 }),
    );
    expect(now().centred).toBe(true);
  });

  it('should hide the dot on the next press when the map is on it, and stop listening', () => {
    const { map, press, now } = locate();
    press();
    act(() => browser.success!(at(LAUTERBRUNNEN)));

    press();

    expect(now().state).toBe('off');
    expect(markers[0]!.removed).toBe(true);
    expect(map.layers.size).toBe(0);
    expect(browser.clearWatch).toHaveBeenCalledWith(7);
  });

  it('should fly back when the map was moved away, the dot kept', () => {
    const { map, press, now } = locate();
    press();
    act(() => browser.success!(at(LAUTERBRUNNEN)));
    act(() => map.jumpTo({ center: BERN }));
    expect(now().centred).toBe(false);

    press();

    expect(now().state).toBe('on');
    expect(map.view.center).toEqual(LAUTERBRUNNEN);
    expect(now().centred).toBe(true);
  });

  it('should keep the dot through a base map switch', () => {
    const { map, press } = locate();
    press();
    act(() => browser.success!(at(LAUTERBRUNNEN)));

    act(() => map.restyle());

    expect(map.layers.has('my-location-accuracy')).toBe(true);
    expect(markers[0]!.removed).toBe(false);
  });

  it('should say the site may not use the location when the browser blocks it', () => {
    const { press, now, notify } = locate();
    press();

    act(() => browser.failure!({ code: 1, PERMISSION_DENIED: 1 }));

    expect(now().state).toBe('off');
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('blocked for this site'));
  });

  it('should give up after 15 seconds without a fix, saying so', () => {
    jest.useFakeTimers();
    const { press, now, notify } = locate();
    press();

    act(() => jest.advanceTimersByTime(FIRST_FIX_MS));

    expect(now().state).toBe('off');
    expect(browser.clearWatch).toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("couldn't be found"));
  });

  it('should keep the last dot when a later fix fails', () => {
    const { press, now, notify } = locate();
    press();
    act(() => browser.success!(at(LAUTERBRUNNEN)));

    act(() => browser.failure!({ code: 2, PERMISSION_DENIED: 1 }));

    expect(now().state).toBe('on');
    expect(notify).not.toHaveBeenCalled();
  });

  it('should cancel a press still waiting for its fix', () => {
    const { map, press, now } = locate();
    press();
    press();

    expect(now().state).toBe('off');
    expect(browser.clearWatch).toHaveBeenCalledWith(7);
    expect(map.flyTo).not.toHaveBeenCalled();
  });

  it('should stop listening when the map page goes', () => {
    const { press, hook } = locate();
    press();
    act(() => browser.success!(at(LAUTERBRUNNEN)));

    hook.unmount();

    expect(browser.clearWatch).toHaveBeenCalledWith(7);
  });
});
