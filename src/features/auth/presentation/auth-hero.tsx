import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useContext, useRef, type ComponentRef, type ReactNode } from 'react';
import { ImageBackground, StatusBar, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FormScrollView, type FormScrollHandle } from '@/core/adaptive/form-scroll';
import { Text } from '@/core/adaptive/text';
import { color, size, space, textShadow } from '@/core/theme/tokens';

const portrait = require('../../../../assets/images/sign-in-portrait.webp');
const landscape = require('../../../../assets/images/sign-in-landscape.webp');

// The PWA's `<picture>` switches photos at this width.
const PORTRAIT_MAX_WIDTH = 768;
/** The product name is a logo more than text: it grows with Dynamic Type only so far. */
export const BRAND_SCALE = 1.3;

type AuthHeroProps = {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
};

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
 * A sign-in form over the photo, as the welcome screen (owner, 2026-11-30): no card. The title and
 * the form stand on the photo at the bottom, in the thumb's reach, over a scrim
 * that turns deep slate from a third down; the fields stay opaque (`TextField`), so what is typed
 * never depends on the photo. The scroll view fills the safe area and its content sits at the
 * bottom: content that fits never scrolls or bounces; taller content (a small phone, large text)
 * scrolls within the safe area. The keyboard insets the scroll view, in the keyboard's own
 * animation, and the focused field scrolls into view above it (`FormScrollView`): the form never
 * lays out again, so moving between the fields (a secure one swaps the keyboard) never makes it
 * jump. Dragging it dismisses the keyboard. The scroll view starts below the navigation bar: a
 * form scrolled up to the keyboard (the code screen's, its buttons above the number pad) passes
 * out of sight there, never under the back button. Children over the photo use the `onContrast`
 * colours and `overPhoto` buttons.
 */
export function AuthHero({ title, subtitle, children }: AuthHeroProps) {
  const insets = useSafeAreaInsets();
  // The transparent navigation bar's height, status bar included (none outside a navigator).
  const header = useContext(HeaderHeightContext) ?? 0;
  const form = useRef<ComponentRef<typeof View>>(null);
  const heading = useRef<ComponentRef<typeof View>>(null);
  const scroll = useRef<FormScrollHandle>(null);

  return (
    <AuthBackdrop scrim={color.scrimForm}>
      {/* Below the clock and the back button: scrolled, the form never passes under either. */}
      <View
        style={[
          styles.fill,
          { paddingTop: Math.max(insets.top, header), paddingBottom: insets.bottom },
        ]}
      >
        <FormScrollView
          ref={scroll}
          // The buttons show above the keyboard with the field: the code's number pad has no
          // return key, so its button is the way on.
          endRef={form}
          // The title stays in sight while it does, as far as the field allows.
          startRef={heading}
          style={styles.fill}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={styles.content}
        >
          {/* A message appearing under a field moves the form, which stands at the bottom, up:
              the scroll follows, so its title stays in sight with the keyboard up. */}
          <View ref={heading} style={styles.column} onLayout={() => scroll.current?.reveal()}>
            {/* No product name: the start screen carries it (owner, 2026-12-09), the forms stay
                uncluttered and fit above the keyboard. */}
            <Text variant="title" role="heading" style={styles.title}>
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
  // At the bottom; a tablet's centred, as wide as a form.
  content: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    paddingBottom: space.lg,
  },
  column: { width: '100%', maxWidth: size.form, gap: space.xs },
  title: { color: color.onContrast, ...textShadow },
  subtitle: { color: color.onContrastVariant, ...textShadow },
  form: { gap: space.md, marginTop: space.lg },
});
