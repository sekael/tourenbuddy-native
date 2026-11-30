import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/core/adaptive/button';
import { Text } from '@/core/adaptive/text';
import { color, size, space, textShadow } from '@/core/theme/tokens';

import { AuthBackdrop, BRAND_SCALE } from './auth-hero';

/**
 * The first signed-out screen: what the app is for, and two doors, as consumer apps open: sign in,
 * the main one (most who see it already have an account, invited by a friend or on a new phone),
 * or create an account. Each leads to its own screen with its own title, so nobody signs in
 * thinking they made an account, or the other way round. The ways to sign in (password, email
 * code, passkey) wait behind the first door.
 *
 * No card (owner, 2026-11-30): the photo fills the screen, the summit clear, and the words and both
 * doors stand on it at the bottom, in the thumb's reach, over a scrim that deepens there. Taller
 * than the screen (a small phone, large text), it scrolls; otherwise it never moves.
 */
export function StartScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    <AuthBackdrop scrim={color.scrimBottom}>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.lg },
        ]}
        alwaysBounceVertical={false}
        contentInsetAdjustmentBehavior="never"
      >
        <View style={styles.column}>
          {/* The product name, whole on one line: at the largest text sizes it shrinks rather than
              break inside the word. */}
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
          <Text variant="title" role="heading" level={2} style={styles.title}>
            {t('auth.start.title')}
          </Text>
          <Text style={styles.subtitle}>{t('auth.start.subtitle')}</Text>
          <View style={styles.doors}>
            <Button
              overPhoto
              label={t('auth.start.signInBtn')}
              onPress={() => router.push('/auth/sign-in')}
            />
            <Button
              overPhoto
              variant="secondary"
              label={t('auth.start.createAccountBtn')}
              onPress={() => router.push('/auth/sign-up')}
            />
          </View>
        </View>
      </ScrollView>
    </AuthBackdrop>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The words and doors at the bottom; a tablet's centred, as wide as a form.
  content: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: space.xl,
  },
  column: { width: '100%', maxWidth: size.form, gap: space.xs },
  brand: { color: color.onContrast, ...textShadow },
  title: { color: color.onContrast, ...textShadow },
  subtitle: { color: color.onContrastVariant, ...textShadow },
  doors: { gap: space.sm, marginTop: space.xl },
});
