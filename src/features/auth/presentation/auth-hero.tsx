import { useRef, type ComponentRef, type ReactNode } from 'react';
import { ImageBackground, StatusBar, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FormScrollView } from '@/core/adaptive/form-scroll';
import { Text } from '@/core/adaptive/text';
import { color, size, space, textShadow } from '@/core/theme/tokens';

const portrait = require('../../../../assets/images/sign-in-portrait.webp');
const landscape = require('../../../../assets/images/sign-in-landscape.webp');

// The PWA's `<picture>` switches photos at this width.
const PORTRAIT_MAX_WIDTH = 768;
/** The product name is a logo more than text: it grows with Dynamic Type only so far. */
export const BRAND_SCALE = 1.3;

type AuthHeroProps = { title: string; subtitle?: ReactNode; children: ReactNode };

/**
 * The signed-out screens' backdrop: the PWA's mountain photo (portrait on a phone, landscape on a
 * wide window) under `scrim`, the status bar light over it while the screen is shown.
 */
export function AuthBackdrop({
  scrim = color.scrim,
  children,
}: {
  scrim?: string;
  children: ReactNode;
}) {
  const narrow = useWindowDimensions().width <= PORTRAIT_MAX_WIDTH;
  return (
    <ImageBackground source={narrow ? portrait : landscape} resizeMode="cover" style={styles.fill}>
      <StatusBar barStyle="light-content" />
      <View style={[StyleSheet.absoluteFill, { backgroundImage: scrim }]} />
      {children}
    </ImageBackground>
  );
}

/**
 * A sign-in form over the photo, as the welcome screen (owner, 2026-11-30): no card. The product
 * name, the title and the form stand on the photo at the bottom, in the thumb's reach, over a scrim
 * that turns deep slate from a third down; the fields stay opaque (`TextField`), so what is typed
 * never depends on the photo. The scroll view fills the safe area and its content sits at the
 * bottom: content that fits never scrolls or bounces; taller content (a small phone, large text)
 * scrolls within the safe area. The keyboard insets the scroll view, in the keyboard's own
 * animation, and the focused field scrolls into view above it (`FormScrollView`): the form never
 * lays out again, so moving between the fields (a secure one swaps the keyboard) never makes it
 * jump. Dragging it dismisses the keyboard. Children over the photo use the `onContrast` colours
 * and `overPhoto` buttons.
 */
export function AuthHero({ title, subtitle, children }: AuthHeroProps) {
  const insets = useSafeAreaInsets();
  const form = useRef<ComponentRef<typeof View>>(null);

  return (
    <AuthBackdrop scrim={color.scrimForm}>
      {/* Within the safe area: scrolled, the form never passes under the clock. */}
      <View style={[styles.fill, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <FormScrollView
          // The buttons show above the keyboard with the field: the code's number pad has no
          // return key, so its button is the way on.
          endRef={form}
          style={styles.fill}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={styles.content}
        >
          <View style={styles.column}>
            {/* The product name, whole on one line: at the largest text sizes it shrinks rather
                than break inside the word. */}
            <Text
              variant="display"
              role="heading"
              style={styles.brand}
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={BRAND_SCALE}
            >
              TourenBuddy
            </Text>
            <Text variant="title" role="heading" level={2} style={styles.brand}>
              {title}
            </Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            <View ref={form} style={styles.form}>
              {children}
            </View>
          </View>
        </FormScrollView>
      </View>
    </AuthBackdrop>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // At the bottom; a tablet's centred, as wide as a form. The top keeps clear of the transparent
  // navigation bar's back button (54 pt on iOS 26) when the form scrolls up to the keyboard.
  content: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: space.xl,
    paddingTop: space.xxxl + space.xs,
    paddingBottom: space.lg,
  },
  column: { width: '100%', maxWidth: size.form, gap: space.xs },
  brand: { color: color.onContrast, ...textShadow },
  subtitle: { color: color.onContrastVariant, ...textShadow },
  form: { gap: space.md, marginTop: space.lg },
});
