import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';
import { BackHandler } from 'react-native';

/**
 * System back runs the page's leading action (back, close, cancel) while its route is on top, as
 * Escape does on the web: a page pushed within a tab goes back one page instead of the tabs
 * switching to the map, and a form's back asks before it drops changes, as its Cancel does.
 */
export function useEscape(onEscape: (() => void) | undefined) {
  const focused = useFocusedRoute();
  const run = useEffectEvent(() => onEscape?.());
  const active = focused && !!onEscape;

  useEffect(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      run();
      return true;
    });
    return () => subscription.remove();
  }, [active]);
}

/**
 * Whether the page's route is on top; outside any navigator (a page rendered on its own, as in
 * tests) it counts as on top. The hook throws there after its only hook call, so the order holds.
 */
function useFocusedRoute() {
  try {
    return useIsFocused();
  } catch {
    return true;
  }
}
