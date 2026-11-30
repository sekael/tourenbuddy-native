import { LocationManager, type GeolocationPosition } from '@maplibre/maplibre-react-native';
import { Alert, Linking } from 'react-native';

import i18n from '@/core/i18n';
import { pointsApart } from '@/features/map/domain/camera-flight';
import type { LngLat } from '@/features/map/domain/entities/trail';

import { useMapStore, type MapState } from './stores/map-store';

/** How long the first fix may take before the user hears it wasn't found (user-location). */
export const FIRST_FIX_MS = 15_000;
/** Close enough to see the paths around: the map flies in this far, or stays closer. */
export const LOCATE_ZOOM = 14;
/** The dot counts as the map's middle within a fingertip of it: the next press hides it. */
const CENTRED_PT = 44;
/** A first fix older than this when the press was answered is a replay of an earlier one. */
const STALE_MS = 10_000;

/** The press being answered: a newer press or a clear makes an older one's late answers moot. */
let press = 0;
let session: {
  listener: (fix: GeolocationPosition) => void;
  timer: ReturnType<typeof setTimeout>;
} | null = null;

/** The dot shows and sits in the map's middle, so the next press hides it. */
export function isCentred({ myLocation, myPosition, center, zoom }: MapState): boolean {
  return (
    myLocation === 'on' &&
    !!myPosition &&
    !!center &&
    zoom != null &&
    pointsApart(myPosition, center, zoom) <= CENTRED_PT
  );
}

/** Off: no dot, no listening (a second press, sign-out). */
export function clearMyLocation() {
  press++;
  if (session) {
    LocationManager.removeListener(session.listener);
    clearTimeout(session.timer);
    session = null;
  }
  useMapStore.setState({ myLocation: 'off', myPosition: null, myAccuracy: 0 });
}

/**
 * The "My location" button (user-location): off → ask for access when never asked, find the
 * position and fly there; while finding it, cancel; while shown, fly back to it when the map moved
 * away, else hide it.
 */
export async function pressMyLocation() {
  const state = useMapStore.getState();
  if (state.myLocation === 'locating') return clearMyLocation();
  if (state.myLocation === 'on') {
    if (isCentred(state) || !state.myPosition) return clearMyLocation();
    return flyTo(state.myPosition);
  }

  const mine = ++press;
  useMapStore.setState({ myLocation: 'locating' });
  const granted = await LocationManager.requestPermissions();
  if (mine !== press) return;
  if (!granted) {
    clearMyLocation();
    return noAccess();
  }

  const asked = Date.now();
  const listener = (fix: GeolocationPosition) => {
    if (mine !== press) return;
    const at: LngLat = [fix.coords.longitude, fix.coords.latitude];
    const myAccuracy = Math.max(fix.coords.accuracy ?? 0, 0);
    if (useMapStore.getState().myLocation === 'on') {
      useMapStore.setState({ myPosition: at, myAccuracy });
      return;
    }
    // The manager hands a new listener the last fix it saw, maybe an hour and a valley ago.
    if (millis(fix.timestamp) < asked - STALE_MS) return;
    clearTimeout(session?.timer);
    useMapStore.setState({ myLocation: 'on', myPosition: at, myAccuracy });
    flyTo(at);
  };
  const timer = setTimeout(() => {
    if (mine !== press) return;
    clearMyLocation();
    Alert.alert(i18n.t('map.location.notFound.title'), i18n.t('map.location.notFound.body'));
  }, FIRST_FIX_MS);
  session = { listener, timer };
  LocationManager.addListener(listener);
}

function flyTo(at: LngLat) {
  const { zoom, requestCamera } = useMapStore.getState();
  requestCamera({ kind: 'fly', center: at, zoom: Math.max(zoom ?? 0, LOCATE_ZOOM) });
}

function noAccess() {
  Alert.alert(i18n.t('map.location.noAccess.title'), i18n.t('map.location.noAccess.body'), [
    { text: i18n.t('common.cancel'), style: 'cancel' },
    { text: i18n.t('common.openSettings'), onPress: () => void Linking.openSettings() },
  ]);
}

/** iOS reports a fix's time in seconds, Android in milliseconds. */
const millis = (timestamp: number) => (timestamp < 1e12 ? timestamp * 1000 : timestamp);
