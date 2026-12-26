import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet } from 'react-native';

import { showAlert } from '@/core/adaptive/alert';
import { Button } from '@/core/adaptive/button';
import { Text } from '@/core/adaptive/text';
import { TextField } from '@/core/adaptive/text-field';
import { holdLink } from '@/core/links/resolve';
import { createLogger } from '@/core/logging/logger';
import { color, fieldType, space, strong } from '@/core/theme/tokens';

import { AuthHero } from './auth-hero';
import { isOffline, passwordFailureReason, rateLimitWait } from './auth-errors';
import { CODE_NEXT, CODE_TITLE, type CodeReason } from './code-reason';
import { lastCodeSentAt, useAuthStore } from './stores/auth-store';

const log = createLogger('VerifyOtp');

const CODE_LENGTH = 6;

/**
 * Supabase refuses a second code to the same address within 60 s. The cooldown runs from this
 * session's send (the sign-in step made it); a reloaded screen starts with none.
 */
export const RESEND_COOLDOWN_S = 60;

/**
 * Second sign-in step: the code from the email, also the one that confirms a new account. It says
 * what the code is for and what follows, where to look when no mail came, and offers a way back to
 * correct the address besides the navigation bar's back button. Signing in leaves it on its own
 * (the routes follow the session); after "Forgot password?" the Password sheet opens next.
 */
export function VerifyOtpScreen({
  email,
  reason = 'sign-in',
}: {
  email: string;
  reason?: CodeReason;
}) {
  const { t } = useTranslation();
  const verifyOtp = useAuthStore((state) => state.verifyOtp);
  const resendEmailOtp = useAuthStore((state) => state.resendEmailOtp);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  // A deadline, not a count: iOS pauses timers while the user is in Mail fetching the code, and
  // the server's limit runs on the clock. Starts from this session's send, if it made one.
  const [resendAt, setResendAt] = useState(() => lastCodeSentAt(email) + RESEND_COOLDOWN_S * 1000);
  const [now, setNow] = useState(Date.now);
  const cooldown = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const counting = cooldown > 0;
  // Refs, not state: two changes in one frame (autofill) must already see the first request.
  const inFlight = useRef(false);
  // The last value sent, so autofill repopulating a rejected code never resubmits it unchanged.
  const attempted = useRef<string | null>(null);

  useEffect(() => {
    if (!counting) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [counting]);

  function coolDown(seconds: number) {
    const start = Date.now();
    setNow(start);
    setResendAt(start + seconds * 1000);
  }

  async function verify(value: string) {
    if (inFlight.current || value.length < CODE_LENGTH) return;
    inFlight.current = true;
    attempted.current = value;
    setError(null);
    setResent(false);
    setVerifying(true);
    try {
      // Signed in either way; the user is already on the map when this alert shows.
      const { passwordError } = await verifyOtp(email, value);
      // The root follows a held link once the signed-in app shows: the sheet for the new password.
      if (reason === 'reset') holdLink('/password');
      if (passwordError) {
        const reason = passwordFailureReason(passwordError, t);
        showAlert(
          t('auth.signUp.passwordNotSavedTitle'),
          reason
            ? t('auth.signUp.passwordNotSavedBecause', { reason })
            : t('auth.signUp.passwordNotSaved'),
        );
      }
    } catch (err) {
      log.warn('Verification failed', err);
      // Only a failure gives the button back: a verified code leaves this screen (the routes follow
      // the session), and the busy label stays until then, not flashing back.
      inFlight.current = false;
      setVerifying(false);
      if (isOffline(err)) {
        setError(t('offline.actionUnavailable'));
      } else {
        // The digits stay: the message asks the user to check them, and a fix resubmits itself.
        setError(t('auth.verifyOtp.verifyError'));
      }
    }
  }

  // Paste, autofill and the QuickType suggestion can bring spaces or a line break along: the same
  // code with formatting, so keep the digits. Six of them submit without a tap.
  function change(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    if (digits.length === CODE_LENGTH && digits !== attempted.current) void verify(digits);
  }

  async function resend() {
    if (cooldown > 0 || resending) return;
    setError(null);
    setResent(false);
    setResending(true);
    try {
      await resendEmailOtp(email);
      setResent(true);
      coolDown(RESEND_COOLDOWN_S);
      // A new code: even one equal to a rejected code submits on its own again.
      attempted.current = null;
    } catch (err) {
      // Wait out the server's own clock rather than show an error.
      const wait = rateLimitWait(err);
      if (wait) coolDown(wait);
      else setError(t(isOffline(err) ? 'offline.actionUnavailable' : 'auth.verifyOtp.resendError'));
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthHero
      // Each way to this screen titled as its own: signing in, confirming, a new password.
      title={t(CODE_TITLE[reason])}
      subtitle={
        // Claims a sent code only when this session sent one.
        <>
          {lastCodeSentAt(email) ? (
            <>
              {t('auth.verifyOtp.sentPrefix')} <Text style={styles.email}>{email}</Text>
              {t('auth.verifyOtp.sentSuffix')}
            </>
          ) : (
            <>
              {t('auth.verifyOtp.emailedTo')} <Text style={styles.email}>{email}</Text>.
            </>
          )}{' '}
          {t(CODE_NEXT[reason])}
        </>
      }
    >
      <TextField
        // The system keyboard in its dark look, as the screen over the photo.
        keyboardAppearance="dark"
        label={t('auth.verifyOtp.inputLabel')}
        // A code's shape, as the PWA's (owner, 2026-12-09): in the large, spaced digits a phrase
        // ran out of room.
        placeholder={t('auth.verifyOtp.inputPlaceholder')}
        value={code}
        onChangeText={change}
        // Offers the code from Mail above the keyboard (iOS); never offered for saving.
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
        keyboardType="number-pad"
        autoFocus
        style={styles.code}
      />
      {error && (
        <Text role="alert" variant="caption" style={styles.error}>
          {error}
        </Text>
      )}
      {resent && (
        <Text role="status" variant="caption" style={styles.success}>
          {t('auth.verifyOtp.resendSuccess')}
        </Text>
      )}
      <Button
        overPhoto
        label={verifying ? t('auth.shared.sendingBtn') : t('auth.verifyOtp.verifyBtn')}
        onPress={() => void verify(code)}
        disabled={verifying || code.length < CODE_LENGTH}
      />
      <Button
        overPhoto
        variant="secondary"
        label={
          cooldown > 0
            ? t('auth.verifyOtp.resendCountdown', { seconds: cooldown })
            : resending
              ? t('auth.shared.sendingBtn')
              : t('auth.verifyOtp.resendBtn')
        }
        onPress={resend}
        disabled={resending || cooldown > 0}
      />
      <Text variant="caption" style={styles.help}>
        {t('auth.verifyOtp.noMail')}
      </Text>
      <Button
        overPhoto
        variant="plain"
        label={t('auth.verifyOtp.otherEmailBtn')}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/auth/sign-in'))}
      />
    </AuthHero>
  );
}

const styles = StyleSheet.create({
  help: { color: color.onContrastVariant, textAlign: 'center', marginTop: space.xs },
  email: { color: color.onContrast, ...strong },
  code: { ...fieldType.code, textAlign: 'center' },
  error: { color: color.errorOnContrast },
  success: { color: color.successOnContrast },
});
