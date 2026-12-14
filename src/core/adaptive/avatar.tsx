import { Image, StyleSheet, View } from 'react-native';

import { color, size } from '@/core/theme/tokens';

import { Text } from './text';

export type AvatarProps = {
  /** The initials shown without a picture or an emoji. */
  letters: string;
  /** A profile picture's local URI. */
  uri?: string;
  /** An emoji in place of a picture, drawn by the platform's emoji font. */
  emoji?: string;
  /** The diameter; the profile row's by default. */
  size?: number;
};

/**
 * Who someone is at a glance, round, beside their name (as Settings shows one): their picture, else
 * their emoji on a soft tint, else their initials on the brand colour.
 */
export function Avatar({ letters, uri, emoji, size: side = size.avatar }: AvatarProps) {
  const round = { width: side, height: side, borderRadius: side / 2 };
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={[styles.avatar, round]}
        aria-hidden
        accessibilityIgnoresInvertColors
      />
    );
  }
  const custom = side !== size.avatar;
  return (
    <View style={[styles.avatar, round, emoji ? styles.emoji : null]} aria-hidden>
      <Text
        variant="title"
        style={[
          emoji ? null : styles.letters,
          emoji
            ? { fontSize: Math.round(side * 0.55), lineHeight: Math.round(side * 0.72) }
            : custom
              ? { fontSize: Math.round(side * 0.4), lineHeight: Math.round(side * 0.5) }
              : null,
        ]}
        maxFontSizeMultiplier={custom || emoji ? 1 : 1.3}
      >
        {emoji ?? letters}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    backgroundColor: color.primary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  emoji: { backgroundColor: color.secondaryContainer },
  letters: { color: color.onPrimary },
});
