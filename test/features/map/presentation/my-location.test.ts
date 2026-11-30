import { LocationManager } from '@maplibre/maplibre-react-native';
import { act } from '@testing-library/react-native';
import { Alert } from 'react-native';

import type { LngLat } from '@/features/map/domain/entities/trail';
import {
  clearMyLocation,
  FIRST_FIX_MS,
  isCentred,
  pressMyLocation,
} from '@/features/map/presentation/my-location';
import { useMapStore } from '@/features/map/presentation/stores/map-store';

type FakeLocation = {
  listeners: unknown[];
  requestPermissions: jest.Mock<Promise<boolean>, []>;
  emit: (fix: { coords: { longitude: number; latitude: number }; timestamp: number }) => void;
};
const device = LocationManager as unknown as FakeLocation;

const LAUTERBRUNNEN: LngLat = [7.909, 46.5935];
const BERN: LngLat = [7.4474, 46.948];

/** A fix as iOS sends it: its time in seconds. */
const fix = ([longitude, latitude]: LngLat, secondsAgo = 0) => ({
  coords: { longitude, latitude },
  timestamp: Date.now() / 1000 - secondsAgo,
});

const state = () => useMapStore.getState();

/** The map showing all of Switzerland, as the app opens. */
function overview() {
  useMapStore.setState({ center: [8.2, 46.8], zoom: 7, camera: null });
}

/** The camera arrived where it was asked to fly, as the map reports after a flight. */
function arrive() {
  const request = state().consumeCamera();
  if (request?.kind === 'fly') state().setView(request.center, request.zoom ?? 0);
  return request;
}

let alert: jest.SpyInstance;

beforeEach(() => {
  clearMyLocation();
  device.listeners = [];
  device.requestPermissions.mockReset().mockResolvedValue(true);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  overview();
});

afterEach(() => {
  alert.mockRestore();
  jest.useRealTimers();
});

describe('my location: the first press', () => {
  it('should find the position, show it and fly there at about zoom 14', async () => {
    await act(() => pressMyLocation());
    expect(state().myLocation).toBe('locating');

    await act(async () => device.emit(fix(LAUTERBRUNNEN)));

    expect(state().myLocation).toBe('on');
    expect(state().myPosition).toEqual(LAUTERBRUNNEN);
    expect(state().camera).toEqual({ kind: 'fly', center: LAUTERBRUNNEN, zoom: 14 });
  });

  it('should keep a closer zoom when the map is already closer', async () => {
    useMapStore.setState({ zoom: 16.5 });
    await act(() => pressMyLocation());
    await act(async () => device.emit(fix(LAUTERBRUNNEN)));

    expect(state().camera).toMatchObject({ zoom: 16.5 });
  });

  it('should wait out a fix left over from an earlier time, and fly to the fresh one', async () => {
    await act(() => pressMyLocation());

    // The manager hands a new listener the last fix it saw: Bern, an hour ago.
    await act(async () => device.emit(fix(BERN, 3600)));
    expect(state().myLocation).toBe('locating');
    expect(state().camera).toBeNull();

    await act(async () => device.emit(fix(LAUTERBRUNNEN)));
    expect(state().camera).toMatchObject({ center: LAUTERBRUNNEN });
  });

  it('should take an Android fix, its time in milliseconds', async () => {
    await act(() => pressMyLocation());
    await act(async () =>
      device.emit({
        coords: { longitude: LAUTERBRUNNEN[0], latitude: LAUTERBRUNNEN[1] },
        timestamp: Date.now(),
      }),
    );

    expect(state().myLocation).toBe('on');
  });

  it('should move the dot as the device moves, the map staying where it is', async () => {
    await act(() => pressMyLocation());
    await act(async () => device.emit(fix(LAUTERBRUNNEN)));
    arrive();

    const walked: LngLat = [7.91, 46.5945];
    await act(async () => device.emit(fix(walked)));

    expect(state().myPosition).toEqual(walked);
    expect(state().camera).toBeNull();
  });
});

describe('my location: no position', () => {
  it('should say access is off, with the way to Settings, and show nothing', async () => {
    device.requestPermissions.mockResolvedValue(false);

    await act(() => pressMyLocation());

    expect(state().myLocation).toBe('off');
    expect(state().camera).toBeNull();
    expect(device.listeners).toHaveLength(0);
    expect(alert).toHaveBeenCalledWith(
      'No access to your location',
      expect.any(String),
      expect.arrayContaining([expect.objectContaining({ text: 'Open Settings' })]),
    );
  });

  it('should give up after 15 seconds without a fix, saying so', async () => {
    jest.useFakeTimers();
    await act(() => pressMyLocation());

    await act(async () => jest.advanceTimersByTime(FIRST_FIX_MS));

    expect(state().myLocation).toBe('off');
    expect(device.listeners).toHaveLength(0);
    expect(alert).toHaveBeenCalledWith('Position not found', expect.any(String));
  });

  it('should not give up on a position already shown', async () => {
    jest.useFakeTimers();
    await act(() => pressMyLocation());
    await act(async () => device.emit(fix(LAUTERBRUNNEN)));

    await act(async () => jest.advanceTimersByTime(FIRST_FIX_MS * 2));

    expect(state().myLocation).toBe('on');
    expect(alert).not.toHaveBeenCalled();
  });
});

describe('my location: the next press', () => {
  async function shown() {
    await act(() => pressMyLocation());
    await act(async () => device.emit(fix(LAUTERBRUNNEN)));
    arrive();
  }

  it('should hide the dot when the map is on it, and stop listening', async () => {
    await shown();
    expect(isCentred(state())).toBe(true);

    await act(() => pressMyLocation());

    expect(state().myLocation).toBe('off');
    expect(state().myPosition).toBeNull();
    expect(device.listeners).toHaveLength(0);
    // The map stays where it is.
    expect(state().camera).toBeNull();
  });

  it('should fly back to the dot when the map was moved away, keeping it shown', async () => {
    await shown();
    state().setView(BERN, 14);
    expect(isCentred(state())).toBe(false);

    await act(() => pressMyLocation());

    expect(state().myLocation).toBe('on');
    expect(state().camera).toMatchObject({ center: LAUTERBRUNNEN });
    arrive();
    // And the press after that hides it: two presses at most.
    await act(() => pressMyLocation());
    expect(state().myLocation).toBe('off');
  });

  it('should fly back once the user walked off the middle of the map', async () => {
    await shown();
    // 500 m north at zoom 14: far more than a fingertip on the screen.
    await act(async () => device.emit(fix([LAUTERBRUNNEN[0], LAUTERBRUNNEN[1] + 0.0045])));

    expect(isCentred(state())).toBe(false);
  });

  it('should cancel a press still waiting for its fix: no dot, no flight', async () => {
    await act(() => pressMyLocation());
    await act(() => pressMyLocation());

    expect(state().myLocation).toBe('off');
    await act(async () => device.emit(fix(LAUTERBRUNNEN)));
    expect(state().myLocation).toBe('off');
    expect(state().camera).toBeNull();
  });

  it('should drop the answer to a press cancelled while the system still asked for access', async () => {
    let answer: (granted: boolean) => void = () => {};
    device.requestPermissions.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    const first = pressMyLocation();
    await act(() => pressMyLocation());
    await act(async () => {
      answer(true);
      await first;
    });

    expect(state().myLocation).toBe('off');
    expect(device.listeners).toHaveLength(0);
  });
});
