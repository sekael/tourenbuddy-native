import { router, type NativeStackNavigationOptions } from 'expo-router';
import type { ReactElement, ReactNode } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { color, radius, space } from '@/core/theme/tokens';
import { useReducedMotion } from '@/core/theme/use-reduced-motion';

import { PageInSheet } from './page-in-sheet';
import { SheetHeader } from './sheet-header';

/**
 * Screen options for a sheet route: a system sheet sized to its content. On iOS it stays clear
 * so the system draws Liquid Glass at partial height; on Android it is the Material bottom sheet.
 */
export const sheetOptions: NativeStackNavigationOptions = {
  presentation: 'formSheet',
  sheetAllowedDetents: 'fitToContents',
  headerShown: false,
  contentStyle: { backgroundColor: Platform.OS === 'ios' ? 'transparent' : color.background },
};

/**
 * A sheet over the map with a medium and a large height; at medium the map beside it stays live
 * (app-navigation "The map's sheets leave the map live"), as Apple Maps shows a place.
 */
export const mapSheetOptions: NativeStackNavigationOptions = {
  presentation: 'formSheet',
  sheetAllowedDetents: [0.5, 1],
  sheetInitialDetentIndex: 0,
  sheetLargestUndimmedDetentIndex: 0,
  sheetGrabberVisible: true,
  sheetExpandsWhenScrolledToEdge: true,
  headerShown: false,
  contentStyle: { backgroundColor: Platform.OS === 'ios' ? 'transparent' : color.background },
};

/**
 * The route step's and track drawing's sheet heights (tour-creation-flow "The route step opens
 * small"): small, ending under the step's card, and medium for its options. Shares of the sheet's
 * full height.
 */
export const stepSheetHeights = [0.4, 0.6];

/**
 * The step sheet's heights at the system text size: a larger text grows the card, so the small
 * height grows with it (up to just under the medium one), or the card's buttons ended under the
 * gesture bar (1.5× on Android, G7).
 */
export function stepSheetHeightsFor(fontScale: number): number[] {
  const [small, medium] = stepSheetHeights as [number, number];
  return [Math.min(small * Math.max(1, fontScale), LARGEST_SMALL), medium];
}

/** The small height's ceiling: still clearly below the medium one (0.6). */
const LARGEST_SMALL = 0.55;

/**
 * The route step's, a pick's and track drawing's sheet (tour-creation-flow): small and medium,
 * both undimmed, so the map above takes taps and drags. It opens small, most of the screen map.
 */
export const stepSheetOptions: NativeStackNavigationOptions = {
  ...mapSheetOptions,
  sheetAllowedDetents: stepSheetHeights,
  sheetInitialDetentIndex: 0,
  sheetLargestUndimmedDetentIndex: 1,
  // Swiping it away would leave the map in a step with no controls: Cancel and Done end it.
  gestureEnabled: false,
};

/** `stepSheetOptions` at the system text size (`stepSheetHeightsFor`). */
export function useStepSheetOptions(): NativeStackNavigationOptions {
  const { fontScale } = useWindowDimensions();
  return { ...stepSheetOptions, sheetAllowedDetents: stepSheetHeightsFor(fontScale) };
}

/**
 * iOS: the sheet as tall as its page (`Screen`'s `fit`), so a few options show no empty half sheet
 * below them; it grows with the page, up to the screen. Android keeps the heights above.
 */
const fitted: NativeStackNavigationOptions =
  Platform.OS === 'ios'
    ? {
        sheetAllowedDetents: 'fitToContents',
        sheetInitialDetentIndex: 0,
        sheetLargestUndimmedDetentIndex: 0,
      }
    : {};
export const fitSheetOptions = { ...mapSheetOptions, ...fitted };

/**
 * Data entry: a full-height modal with its own navigation bar (Cancel, Save). Android covers the
 * screens below without taking them off the screen (`transparentModal`, its page is opaque): an
 * opaque modal detaches them, and the map's GL surface with them, so closing the form showed a
 * white map that loaded its tiles anew and the tour's sheet sliding in again. It slides up, as on
 * iOS (Reduce Motion: `useFormModalOptions`).
 */
export const formModalOptions: NativeStackNavigationOptions = {
  presentation: Platform.OS === 'android' ? 'transparentModal' : 'modal',
  ...(Platform.OS === 'android' ? { animation: 'slide_from_bottom' as const } : {}),
  headerShown: false,
  contentStyle: { backgroundColor: color.surface },
};

/** `formModalOptions`, fading in instead of sliding on Android with Reduce Motion on. */
export function useFormModalOptions(): NativeStackNavigationOptions {
  const reduced = useReducedMotion();
  return reduced && Platform.OS === 'android'
    ? { ...formModalOptions, animation: 'fade' }
    : formModalOptions;
}

/**
 * The welcome sheet (onboarding): iOS, as tall as its page and dimming the app behind it, so a new
 * account's two name fields aren't a screen of empty space; Android keeps the full-height modal.
 */
export const welcomeSheetOptions: NativeStackNavigationOptions =
  Platform.OS === 'ios'
    ? { ...fitSheetOptions, sheetLargestUndimmedDetentIndex: 'none' }
    : formModalOptions;

/**
 * The stack's screen layout: native presents sheets itself (web: a panel beside the map). Android
 * draws what its bottom sheet leaves out: Material's drag handle where iOS shows the grabber, and
 * pages without the status bar's inset (`PageInSheet`), as the sheet stops under it.
 */
export const sheetLayout =
  Platform.OS === 'android'
    ? ({ options, children }: { options: NativeStackNavigationOptions; children: ReactElement }) =>
        options.presentation === 'formSheet' ? (
          <PageInSheet value>
            {options.sheetGrabberVisible ? (
              <View style={styles.fill}>
                <View style={styles.handle} />
                {children}
              </View>
            ) : (
              children
            )}
          </PageInSheet>
        ) : (
          children
        )
    : undefined;

export type SheetProps = { title: string; children: ReactNode };

/** Content of a sheet route: title, close button, then the body, sized to fit. */
export function Sheet({ title, children }: SheetProps) {
  return (
    <SafeAreaView edges={{ bottom: 'maximum' }} style={styles.sheet}>
      <SheetHeader title={title} onClose={() => router.back()} />
      {children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: space.xl },
  fill: { flex: 1, backgroundColor: color.surface },
  // Material 3's drag handle, 32 × 4 dp and centred, a little closer to the bar under it.
  handle: {
    alignSelf: 'center',
    width: 32,
    height: 4,
    marginTop: space.md,
    borderRadius: radius.pill,
    backgroundColor: color.onSurfaceVariant,
    opacity: 0.4,
  },
});
