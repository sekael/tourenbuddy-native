import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Button } from '@/core/adaptive/button';

import { AuthHero } from './auth-hero';

/**
 * The first signed-out screen: what the app is for, and two doors, as consumer apps open: sign in,
 * the main one (most who see it already have an account, invited by a friend or on a new phone),
 * or create an account. Each leads to its own screen with its own title, so nobody signs in
 * thinking they made an account, or the other way round. The ways to sign in (password, email
 * code, passkey) wait behind the first door.
 */
export function StartScreen() {
  const { t } = useTranslation();

  return (
    <AuthHero title={t('auth.start.title')} subtitle={t('auth.start.subtitle')}>
      <Button label={t('auth.start.signInBtn')} onPress={() => router.push('/auth/sign-in')} />
      <Button
        variant="secondary"
        label={t('auth.start.createAccountBtn')}
        onPress={() => router.push('/auth/sign-up')}
      />
    </AuthHero>
  );
}
