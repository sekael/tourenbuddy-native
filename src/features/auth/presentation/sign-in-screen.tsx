import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Platform, StyleSheet } from 'react-native';

import { Button } from '@/core/adaptive/button';
import { Text } from '@/core/adaptive/text';
import { TextField, type TextFieldHandle } from '@/core/adaptive/text-field';
import { createLogger } from '@/core/logging/logger';
import { color, space } from '@/core/theme/tokens';

import { PasskeyError, passkeysSupported } from '../data/passkeys';
import { isEmail } from '../domain/credentials';
import { AuthHero } from './auth-hero';
import { passkeyErrorMessage, sendErrorMessage, signInErrorMessage } from './auth-errors';
import { useAuthStore } from './stores/auth-store';

const log = createLogger('SignIn');

type Way = 'password' | 'code' | 'reset' | 'passkey';

/**
 * Sign in, behind the start screen's first door. The email and the password form one pair for
 * AutoFill, which fills and saves both. The password is the way in, with "Forgot password?" under
 * it: an email code signs in, then the Password sheet opens for a new one. Below, smaller, the ways
 * without one: an email code (the PWA's flow) and a passkey with Face ID (iOS), named by what the
 * user does, not by the technique (#79). No way to Create account here (owner, 2026-12-09): the
 * start screen's other door is one step back, and the address typed here goes along (`typedEmail`).
 */
export function SignInScreen() {
  const { t } = useTranslation();
  const sendEmailOtp = useAuthStore((state) => state.sendEmailOtp);
  const signInWithPassword = useAuthStore((state) => state.signInWithPassword);
  const signInWithPasskey = useAuthStore((state) => state.signInWithPasskey);
  const [email, setEmail] = useState(() => useAuthStore.getState().typedEmail ?? '');
  useEffect(() => useAuthStore.setState({ typedEmail: email }), [email]);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<Way | null>(null);
  // A ref, not state: a second tap in the same frame must already see the first request.
  const inFlight = useRef(false);
  const passwordField = useRef<TextFieldHandle>(null);

  /** A message about what was typed goes as soon as it changes, not at the next tap. */
  const typed = (set: (value: string) => void) => (value: string) => {
    set(value);
    setError(null);
  };

  // A code screen pushed over this one leaves it mounted: back here, the buttons are free again.
  useFocusEffect(
    useCallback(() => {
      inFlight.current = false;
      setRunning(null);
    }, []),
  );

  // Only a failure frees the buttons: a success leaves this screen (the session, or the code
  // screen pushed over it), and its busy label stays until then instead of flashing back.
  async function run(
    way: Way,
    request: () => Promise<void>,
    explain: (err: unknown) => string | null,
  ) {
    inFlight.current = true;
    setRunning(way);
    try {
      await request();
    } catch (err) {
      log.warn(`Signing in (${way}) failed`, err);
      setError(explain(err));
      inFlight.current = false;
      setRunning(null);
    }
  }

  /** The typed address, or null after saying it is not one (or that a code needs one first). */
  function address(forCode = false) {
    // Autofill and paste can bring whitespace along; a browser's email field drops it too.
    const value = email.trim();
    if (isEmail(value)) return value;
    setError(t(forCode && !value ? 'auth.signIn.emailFirst' : 'auth.emailEntry.invalidEmail'));
    return null;
  }

  function signIn() {
    if (inFlight.current) return;
    setError(null);
    const value = address();
    if (!value) return;
    if (!password) {
      setError(t('auth.signIn.passwordRequired'));
      return;
    }
    void run(
      'password',
      () => signInWithPassword(value, password),
      (err) => signInErrorMessage(err, t),
    );
  }

  /** An email code; `reset`: the code screen then opens the Password sheet once signed in. */
  function sendCode(reason: 'sign-in' | 'reset') {
    if (inFlight.current) return;
    setError(null);
    const value = address(true);
    if (!value) return;
    void run(
      reason === 'reset' ? 'reset' : 'code',
      async () => {
        await sendEmailOtp(value);
        // Android keeps this screen's keyboard (letters) for the code's field and never says it is
        // up, so the code screen opened under it: closed, the field opens its own number pad.
        if (Platform.OS === 'android') Keyboard.dismiss();
        router.push({ pathname: '/auth/verify-otp', params: { email: value, reason } });
      },
      (err) => sendErrorMessage(err, t),
    );
  }

  function signInWithKey() {
    if (inFlight.current) return;
    setError(null);
    void run('passkey', signInWithPasskey, (err) =>
      // The button says Face ID: no passkey on the device is Face ID not set up yet.
      err instanceof PasskeyError && err.reason === 'noCredentials'
        ? t('auth.signIn.faceIdNotSetUp')
        : passkeyErrorMessage(err, t),
    );
  }

  return (
    <AuthHero title={t('auth.signIn.title')} subtitle={t('auth.signIn.subtitle')}>
      <TextField
        // The system keyboard in its dark look, as the screen over the photo.
        keyboardAppearance="dark"
        label={t('auth.emailEntry.emailLabel')}
        placeholder={t('auth.emailEntry.emailPlaceholder')}
        // The address may come from the other screen (`typedEmail`): easy to replace.
        clearable
        value={email}
        onChangeText={typed(setEmail)}
        // The account's name, so AutoFill pairs it with the password (an email address keyboard).
        textContentType="username"
        autoComplete="username"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordField.current?.focus()}
      />
      <TextField
        keyboardAppearance="dark"
        ref={passwordField}
        label={t('auth.signIn.passwordLabel')}
        value={password}
        onChangeText={typed(setPassword)}
        secureTextEntry
        textContentType="password"
        autoComplete="current-password"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="go"
        submitBehavior="blurAndSubmit"
        onSubmitEditing={signIn}
      />
      {error && (
        <Text role="alert" variant="caption" style={styles.error}>
          {error}
        </Text>
      )}
      <Button
        overPhoto
        label={running === 'password' ? t('auth.signIn.signingInBtn') : t('auth.signIn.signInBtn')}
        onPress={signIn}
        disabled={running !== null}
      />
      <Button
        overPhoto
        variant="plain"
        label={
          running === 'reset' ? t('auth.shared.sendingBtn') : t('auth.signIn.forgotPasswordBtn')
        }
        onPress={() => sendCode('reset')}
        disabled={running !== null}
      />
      <Text variant="caption" style={styles.or}>
        {t('auth.signIn.withoutPassword')}
      </Text>
      {/* One under the other: side by side, a label that wraps made the pills unequal. */}
      <Button
        overPhoto
        variant="secondary"
        label={running === 'code' ? t('auth.shared.sendingBtn') : t('auth.signIn.emailCodeBtn')}
        onPress={() => sendCode('sign-in')}
        disabled={running !== null}
      />
      {passkeysSupported && (
        <Button
          overPhoto
          variant="secondary"
          label={
            running === 'passkey' ? t('auth.signIn.signingInBtn') : t('auth.signIn.passkeyBtn')
          }
          onPress={signInWithKey}
          disabled={running !== null}
        />
      )}
    </AuthHero>
  );
}

const styles = StyleSheet.create({
  error: { color: color.errorOnContrast },
  or: { color: color.onContrastVariant, textAlign: 'center', marginTop: space.xs },
});
