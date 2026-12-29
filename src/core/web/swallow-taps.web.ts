import { useEffect } from 'react';

/** Longer than the second tap of a double tap takes, shorter than aiming at something else. */
const SWALLOW_MS = 350;

let release: ReturnType<typeof setTimeout> | undefined;

/**
 * Stops a tap. Only one a finger or a mouse made: a click the app makes itself (a file picker
 * opened from code) goes through.
 */
export function swallowTap(event: Pick<Event, 'isTrusted' | 'stopPropagation' | 'preventDefault'>) {
  if (!event.isTrusted) return;
  event.stopPropagation();
  event.preventDefault();
}

/**
 * For a moment, taps reach nothing. A page that closes under the finger (a save, a back) uncovers
 * what was behind it, and the second tap of a double tap landed there: on the map, which closes
 * the open tour (#100).
 */
export function swallowTaps() {
  // With a mouse the second click also arrives as a double click, which zooms the map (#100).
  const taps = ['click', 'dblclick'];
  taps.forEach((tap) => document.addEventListener(tap, swallowTap, true));
  // One window, started anew by each call: the listener is shared, so the timer of an earlier
  // call (two pages closing one after the other) ended a later call's window early.
  clearTimeout(release);
  release = setTimeout(
    () => taps.forEach((tap) => document.removeEventListener(tap, swallowTap, true)),
    SWALLOW_MS,
  );
}

/** `swallowTaps` when the surface that calls it goes away. */
export function useSwallowTapsOnClose() {
  useEffect(() => swallowTaps, []);
}
