import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Platform, StyleSheet } from 'react-native';

import { Button } from '@/core/adaptive/button';
import { linkMark, LinkedText } from '@/core/adaptive/linked-text';
import { Text } from '@/core/adaptive/text';
import { TextField, type TextFieldHandle } from '@/core/adaptive/text-field';
import { createLogger } from '@/core/logging/logger';
import { color, space } from '@/core/theme/tokens';

import { isEmail, PASSWORD_RULES, passwordProblem } from '../domain/credentials';
import { AuthHero } from './auth-hero';
import { passwordProblemMessage, sendErrorMessage } from './auth-errors';
import { PasswordChecklist } from './password-checklist';
import { useAuthStore } from './stores/auth-store';

const log = createLogger('SignUp');

/**
 * Create account: an email and a new password (iOS suggests a strong one and offers to save the
 * pair). The email code comes first, for a new address and an existing account alike, so the
 * screen never tells whether the address has an account; the password follows once the code is
 * verified (`verifyOtp`). The password meets the server's rules before the code is sent: refused
 * after it, the account would exist without the password. Its rules tick off as it is typed.
 * Below, the account without a password (#79): only the code, as signing in with a code does.
 * The typed address is shared with Sign in (`typedEmail`), so going between them keeps it.
 */
export function SignUpScreen({ initialEmail = '' }: { initialEmail?: string }) {
  const { t } = useTranslation();
  const signUp = useAuthStore((state) => state.signUp);
  const sendEmailOtp = useAuthStore((state) => state.sendEmailOtp);
  const [email, setEmail] = useState(
    () => initialEmail || useAuthStore.getState().typedEmail || '',
  );
  useEffect(() => useAuthStore.setState({ typedEmail: email }), [email]);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<'password' | 'code' | null>(null);
  // A ref, not state: a second tap in the same frame must already see the first request.
  const inFlight = useRef(false);
  const passwordField = useRef<TextFieldHandle>(null);

  /** A message about what was typed goes as soon as it changes, not at the next tap. */
  const typed = (set: (value: string) => void) => (value: string) => {
    set(value);
    setError(null);
  };

  /** With the password, or (`withPassword` false) an account that signs in with codes only. */
  async function create(withPassword = true) {
    if (inFlight.current) return;
    const address = email.trim();
    setError(null);
    if (!isEmail(address)) {
      setError(t('auth.emailEntry.invalidEmail'));
      return;
    }
    const problem = withPassword ? passwordProblem(password) : null;
    if (problem) {
      setError(passwordProblemMessage(problem, t));
      return;
    }
    inFlight.current = true;
    setSending(withPassword ? 'password' : 'code');
    try {
      await (withPassword ? signUp(address, password) : sendEmailOtp(address));
      // Android keeps this screen's keyboard (letters) for the code's field and never says it is
      // up, so the code screen opened under it: closed, the field opens its own number pad.
      if (Platform.OS === 'android') Keyboard.dismiss();
      router.push({ pathname: '/auth/verify-otp', params: { email: address, reason: 'sign-up' } });
    } catch (err) {
      log.warn('Sending the code failed', err);
      setError(sendErrorMessage(err, t));
      // Only a failure frees the buttons: the code screen pushed over this one keeps the busy label
      // until the user comes back (the focus effect below).
      inFlight.current = false;
      setSending(null);
    }
  }

  useFocusEffect(
    useCallback(() => {
      inFlight.current = false;
      setSending(null);
    }, []),
  );

  return (
    <AuthHero title={t('auth.signUp.title')} subtitle={t('auth.signUp.subtitle')}>
      <TextField
        // The system keyboard in its dark look, as the screen over the photo.
        keyboardAppearance="dark"
        label={t('auth.emailEntry.emailLabel')}
        placeholder={t('auth.emailEntry.emailPlaceholder')}
        // The address may come from the other screen (`typedEmail`): easy to replace.
        clearable
        value={email}
        onChangeText={typed(setEmail)}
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
        label={t('auth.password.newLabel')}
        value={password}
        onChangeText={typed(setPassword)}
        secureTextEntry
        textContentType="newPassword"
        autoComplete="new-password"
        passwordRules={PASSWORD_RULES}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="go"
        submitBehavior="blurAndSubmit"
        onSubmitEditing={() => void create()}
      />
      <PasswordChecklist password={password} overPhoto />
      {error && (
        <Text role="alert" variant="caption" style={styles.error}>
          {error}
        </Text>
      )}
      <Button
        overPhoto
        label={sending === 'password' ? t('auth.shared.sendingBtn') : t('auth.signUp.createBtn')}
        onPress={() => void create()}
        disabled={sending !== null}
      />
      <Text variant="caption" style={styles.or}>
        {t('auth.signUp.withoutPassword')}
      </Text>
      <Button
        overPhoto
        variant="secondary"
        label={
          sending === 'code' ? t('auth.shared.sendingBtn') : t('auth.signUp.withoutPasswordBtn')
        }
        onPress={() => void create(false)}
        disabled={sending !== null}
      />
      {/* terms-acceptance: both documents before the address is sent, readable in the app. */}
      <LinkedText
        variant="caption"
        style={styles.note}
        linkStyle={styles.link}
        text={t('terms.signUpNote', { terms: linkMark('terms'), privacy: linkMark('privacy') })}
        links={{
          terms: { label: t('terms.termsLink'), onPress: () => openLegal('terms') },
          privacy: { label: t('terms.privacyLink'), onPress: () => openLegal('privacy') },
        }}
      />
    </AuthHero>
  );
}

const openLegal = (name: 'terms' | 'privacy') =>
  router.push({ pathname: '/auth/legal', params: { name } });

const styles = StyleSheet.create({
  error: { color: color.errorOnContrast },
  note: { color: color.onContrastVariant },
  or: { color: color.onContrastVariant, textAlign: 'center', marginTop: space.xs },
  // White and underlined: the app's blue doesn't read on the photo's slate.
  link: { color: color.onContrast, textDecorationLine: 'underline' },
});
