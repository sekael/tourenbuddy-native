import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/core/adaptive/icon';
import type { IconName } from '@/core/adaptive/icons';
import { Text } from '@/core/adaptive/text';
import { color, radius, size, space, strong } from '@/core/theme/tokens';
import type { RouteStep } from '@/features/map/domain/route-plan';

export type RouteStop = {
  step: RouteStep;
  icon: IconName;
  /** The step's name: "Start", "Goal", "End" (or "Landing"). */
  name: string;
  /** The place's name, "Loading…", "Required" or "Optional". */
  value: string;
};

/** From this text size on the three stack, one per line, as the date rows do. */
const STACKED_SCALE = 1.7;
/** How far a pill's text may shrink to stay whole on its line. */
const FIT_SCALE = 0.8;

/**
 * Start · goal · end side by side, as the web planner shows them (tour-creation-flow "The route
 * step opens small"): the one the next map tap sets stands out as a selected segment, a tap on
 * another makes it the one. Each shows its place, or whether it is required.
 */
export function RouteStops({
  label,
  stops,
  active,
  onSelect,
}: {
  label: string;
  stops: RouteStop[];
  active: RouteStep;
  onSelect: (step: RouteStep) => void;
}) {
  const { fontScale } = useWindowDimensions();
  return (
    <View
      role="group"
      aria-label={label}
      style={[styles.stops, fontScale >= STACKED_SCALE && styles.stacked]}
    >
      {stops.map(({ step, icon, name, value }) => {
        const selected = step === active;
        return (
          <Pressable
            key={step}
            role="button"
            aria-label={`${name}: ${value}`}
            aria-selected={selected}
            onPress={() => {
              void Haptics.selectionAsync();
              onSelect(step);
            }}
            style={({ pressed }) => [
              styles.stop,
              selected && styles.selected,
              pressed && !selected && styles.pressed,
            ]}
          >
            <View style={styles.head}>
              <Icon
                name={icon}
                size={16}
                color={selected ? color.primary : color.onSurfaceVariant}
              />
              <Text
                variant="caption"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={FIT_SCALE}
                style={selected ? styles.selectedName : styles.name}
              >
                {name}
              </Text>
            </View>
            <Text
              variant="caption"
              numberOfLines={1}
              // Up to the stacked layout, a large text shrinks a little before it is cut
              // ("Erforderli…" at 1.5×, G7).
              adjustsFontSizeToFit
              minimumFontScale={FIT_SCALE}
              style={styles.value}
            >
              {value}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  stops: { flexDirection: 'row', gap: space.xxs },
  stacked: { flexDirection: 'column' },
  stop: {
    flex: 1,
    minHeight: size.touch,
    justifyContent: 'center',
    paddingHorizontal: space.xs,
    paddingVertical: space.xxs,
    borderRadius: radius.sm,
    backgroundColor: color.neutralContainer,
  },
  selected: { backgroundColor: color.secondaryContainer },
  pressed: { backgroundColor: color.divider },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.xxs },
  name: { ...strong, flexShrink: 1, color: color.onSurfaceVariant },
  selectedName: { ...strong, flexShrink: 1, color: color.onSecondaryContainer },
  value: { color: color.onSurface },
});
