import { Pressable, StyleSheet } from 'react-native';

import { color, motion, opacity, radius, size, space } from '@/core/theme/tokens';
import { useReducedMotion } from '@/core/theme/use-reduced-motion';

import { Text } from './text';

export type ButtonProps = {
  label: string;
  onPress: () => void;
  /** `primary` for the screen's main action, `secondary` for the others, `plain` for a way elsewhere. */
  variant?: 'primary' | 'secondary' | 'plain';
  disabled?: boolean;
  /** On a photo (the welcome screen): the secondary and plain ones in white, as the text there. */
  overPhoto?: boolean;
};

/**
 * Full-width Material 3 button (Android and web): filled for primary, tonal for secondary, a text
 * button for plain; over a photo, the tonal one frosted white.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  overPhoto = false,
}: ButtonProps) {
  const reducedMotion = useReducedMotion();
  const photo = overPhoto && variant !== 'primary';

  return (
    <Pressable
      role="button"
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles[variant],
        photo && variant === 'secondary' && styles.secondaryOverPhoto,
        pressed && pressedStyles[variant],
        pressed && photo && variant === 'secondary' && pressedStyles.secondaryOverPhoto,
        pressed && !reducedMotion && styles.scaled,
        disabled && styles.disabled,
      ]}
    >
      <Text
        variant="label"
        style={[styles.label, { color: photo ? color.onContrast : labelColor[variant] }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const labelColor = {
  primary: color.onFab,
  secondary: color.onSecondaryContainer,
  plain: color.primary,
} as const;

const styles = StyleSheet.create({
  button: {
    minHeight: size.touch,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xl,
  },
  // A long label wraps centred, as the system buttons do.
  label: { textAlign: 'center' },
  primary: { backgroundColor: color.primary },
  secondary: { backgroundColor: color.secondaryContainer },
  secondaryOverPhoto: { backgroundColor: color.contrastContainer },
  plain: {},
  scaled: { transform: [{ scale: motion.pressScale }] },
  disabled: { opacity: opacity.disabled },
});

const pressedStyles = StyleSheet.create({
  primary: { backgroundColor: color.fab },
  secondary: { backgroundColor: color.secondaryContainerPressed },
  secondaryOverPhoto: { backgroundColor: color.contrastContainerPressed },
  plain: { backgroundColor: color.surfaceVariant },
});
