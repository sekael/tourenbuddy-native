import { useNavigation, type NativeStackNavigationProp } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListRow, ListSection } from '@/core/adaptive/list';
import { stepSheetHeightsFor } from '@/core/adaptive/sheet';
import { Text } from '@/core/adaptive/text';
import { color, space } from '@/core/theme/tokens';
import type { LocationResult } from '@/features/map/data/services/swisstopo-search-service';
import { useMapStore } from '@/features/map/presentation/stores/map-store';
import {
  resultKey,
  resultSubtitle,
  type useLocationSearch,
} from '@/features/map/presentation/use-location-search';

/**
 * What the route step and track drawing share (tour-creation-flow "The route step opens small",
 * track-drawing "Drawing shares the route step's sheet"): one card at the sheet's small height,
 * the search's results, the map flying to a chosen place, and the sheet's height told to the map.
 */

/** The card: what is set (the step's own), what the next tap does, and the edit buttons. */
export function StepCard({
  summary,
  next,
  actions,
}: {
  summary?: ReactNode;
  next: string;
  actions: ReactNode;
}) {
  return (
    <View style={styles.card}>
      {summary}
      <Text variant="caption" style={styles.next}>
        {next}
      </Text>
      {actions}
    </View>
  );
}

type Search = ReturnType<typeof useLocationSearch>;

/** The search's results while there are any: the card makes room for them (`searching`). */
export function StepSearchResults({
  search,
  onChoose,
}: {
  search: Search;
  onChoose?: (result: LocationResult) => void;
}) {
  const { t } = useTranslation();
  if (!searching(search)) return null;
  return (
    <ListSection title={t('tours.picker.search.label')}>
      {search.failed ? (
        <ListRow title={t('tours.picker.search.error')} icon="warning" />
      ) : (
        search.results.slice(0, 8).map((result) => (
          <ListRow
            key={resultKey(result)}
            title={result.name}
            subtitle={resultSubtitle(t, result)}
            icon={result.origin === 'stop' ? 'directions_bus' : 'location_on'}
            onPress={() => {
              search.take(result);
              showPlace(result);
              onChoose?.(result);
            }}
          />
        ))
      )}
    </ListSection>
  );
}

/**
 * Results (or the search's failure) show: they take the card's place, the room the keyboard
 * leaves at the sheet's small height. Choosing one clears the search and brings the card back.
 */
export const searching = (search: Search) => search.results.length > 0 || search.failed;

/**
 * The map flies to a chosen place at the place's own zoom (a village closer than a region),
 * centred above the sheet, and stays there while the step's line forms: the step's framing waits
 * until the next tap on the map.
 */
function showPlace(result: LocationResult) {
  const map = useMapStore.getState();
  useMapStore.setState({ cameraHeld: true });
  map.requestCamera({ kind: 'fly', center: [result.lng, result.lat], zoom: result.zoom });
}

/**
 * The map frames above the step's sheet at the height it stands at, small or medium. A share of
 * the sheet's full height, which ends under the status bar.
 *
 * Returns whether the sheet shows only its card: Android's sheet at its small height. Its small
 * height is a share of the screen, so the rows below the card showed cut off under the gesture bar
 * (round 16, F-G19-route-card-clipped); they come with the medium height. iOS shows them as before.
 */
export function useStepSheetInset() {
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const { height, fontScale } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  // It opens at the small height; a new window size or text size keeps the height it stands at.
  const at = useRef(0);
  const [small, setSmall] = useState(true);
  useEffect(() => {
    const heights = stepSheetHeightsFor(fontScale);
    const cover = (index: number) => {
      at.current = index;
      useMapStore.getState().setBottomInset((height - top) * (heights[index] ?? heights[0]!));
      setSmall(index <= 0);
    };
    cover(at.current);
    const off = navigation.addListener('sheetDetentChange', (e) => cover(e.data.index));
    return () => {
      off();
      useMapStore.getState().setBottomInset(0);
    };
  }, [navigation, height, top, fontScale]);
  return Platform.OS === 'android' && small;
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  next: { color: color.onSurfaceVariant },
});
