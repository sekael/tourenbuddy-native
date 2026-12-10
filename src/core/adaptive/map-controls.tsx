import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { color, motion, radius, shadow, size, space, strong } from '@/core/theme/tokens';
import { useReducedMotion } from '@/core/theme/use-reduced-motion';

import { Icon } from './icon';
import type { IconName } from './icons';
import { Text } from './text';

/**
 * Floating controls over the map (#346 section 5, "Map floating buttons"): a capsule of actions
 * and a round button. Android and the web draw Material 3 floating controls; iOS draws Liquid Glass
 * (`map-controls.ios.tsx`).
 */
export type CapsuleItem = {
  id: string;
  label: string;
  icon: IconName;
  /** Icon only (the label becomes the accessible name). */
  iconOnly?: boolean;
  /** What a press does, when the label does not say it (VoiceOver and TalkBack read it last). */
  hint?: string;
  onPress: () => void;
  disabled?: boolean;
};

export function GlassCapsule({ items, label }: { items: CapsuleItem[]; label: string }) {
  const reducedMotion = useReducedMotion();
  return (
    <View role="toolbar" aria-label={label} style={styles.capsule}>
      {items.map((item, index) => (
        <View key={item.id} style={styles.segmentRow}>
          {index > 0 ? <View style={styles.divider} /> : null}
          <Pressable
            role="button"
            aria-label={item.label}
            accessibilityHint={item.hint}
            disabled={item.disabled}
            onPress={item.onPress}
            style={({ pressed }) => [
              styles.segment,
              pressed && styles.pressed,
              pressed && !reducedMotion && styles.scaled,
              item.disabled && styles.disabled,
            ]}
          >
            <Icon name={item.icon} color={color.onFab} />
            {item.iconOnly ? null : (
              <Text
                variant="label"
                style={styles.label}
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
                // Never wider than the room the round controls leave: the words shrink instead.
                adjustsFontSizeToFit
              >
                {item.label}
              </Text>
            )}
          </Pressable>
        </View>
      ))}
    </View>
  );
}

export function GlassCircleButton({
  label,
  hint,
  icon,
  onPress,
}: {
  label: string;
  hint?: string;
  icon: IconName;
  onPress: () => void;
}) {
  const reducedMotion = useReducedMotion();
  return (
    <Pressable
      role="button"
      aria-label={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.circle, pressed && !reducedMotion && styles.scaled]}
    >
      <Icon name={icon} color={color.onSecondaryContainer} />
    </Pressable>
  );
}

/**
 * A round switch over the map (my location): the surface with a blue glyph while off, the app's
 * blue with a white glyph while on. Its state is the accessible value, what a press does its hint.
 */
export function GlassRoundToggle({
  label,
  value,
  hint,
  icon,
  on,
  busy = false,
  onPress,
}: {
  label: string;
  value: string;
  hint: string;
  icon: IconName;
  on: boolean;
  /** Waiting for an answer (the position being found): a spinner in the glyph's place. */
  busy?: boolean;
  onPress: () => void;
}) {
  const reducedMotion = useReducedMotion();
  return (
    <Pressable
      role="button"
      aria-label={label}
      accessibilityValue={{ text: value }}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [
        styles.circle,
        styles.round,
        on && styles.chipOn,
        pressed && !reducedMotion && styles.scaled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color.primary} />
      ) : (
        <Icon name={icon} color={on ? color.onFab : color.primary} />
      )}
    </Pressable>
  );
}

/** A layer switch over the map (the step's overlays): a chip, filled with the app's blue while on. */
export function GlassToggle({
  label,
  icon,
  on,
  onPress,
}: {
  label: string;
  icon: IconName;
  on: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      role="checkbox"
      aria-label={label}
      aria-checked={on}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.statusPressed]}
    >
      <Icon name={icon} size={20} color={on ? color.onFab : color.primary} />
      <Text variant="caption" style={[strong, { color: on ? color.onFab : color.onSurface }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A status capsule over the app (offline, syncing); a button only when it leads somewhere. */
export function GlassStatus({
  label,
  icon,
  onPress,
  warning = false,
}: {
  label: string;
  icon: IconName;
  onPress?: () => void;
  warning?: boolean;
}) {
  const tint = warning ? color.error : color.onSurface;
  return (
    <Pressable
      role={onPress ? 'button' : 'status'}
      aria-label={label}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.status, pressed && styles.statusPressed]}
    >
      <Icon name={icon} color={tint} size={16} />
      <Text variant="caption" style={[strong, { color: tint }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  capsule: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: color.fab,
    borderRadius: radius.pill,
    boxShadow: shadow.md,
    overflow: 'hidden',
  },
  segmentRow: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  divider: { width: 1, height: 24, backgroundColor: color.onFabDivider },
  segment: {
    minHeight: size.fab,
    minWidth: size.fab,
    flexShrink: 1,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  label: { color: color.onFab, flexShrink: 1 },
  pressed: { backgroundColor: color.primary },
  scaled: { transform: [{ scale: motion.pressScale }] },
  disabled: { opacity: 0.38 },
  chip: {
    minHeight: size.touch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xxs + 2,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: color.background,
    boxShadow: shadow.md,
  },
  chipOn: { backgroundColor: color.fab },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
    boxShadow: shadow.md,
  },
  statusPressed: { backgroundColor: color.surfaceVariant },
  // A smaller round control, off the controls row (my location).
  round: { width: size.touch, height: size.touch, backgroundColor: color.background },
  circle: {
    width: size.fab,
    height: size.fab,
    borderRadius: radius.pill,
    backgroundColor: color.secondaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: shadow.md,
  },
});
