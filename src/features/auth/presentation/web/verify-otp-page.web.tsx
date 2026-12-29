import { AuthApiError } from '@supabase/supabase-js';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { BaseButton } from '@/core/web/base-button.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { holdLink } from '@/core/links/resolve';
import { createLogger } from '@/core/logging/logger';
import { classes } from '@/core/web/classes';
import { lastCodeSentAt, useAuthStore } from '@/features/auth/presentation/stores/auth-store';

import { isOffline, passwordFailureReason } from '../auth-errors';
import { CODE_NEXT, CODE_TITLE, codeReason } from '../code-reason';
import { AuthHeroLayout } from './auth-hero-layout.web';
import styles from './verify-otp-page.module.css';

const c = classes(styles);
const log = createLogger('VerifyOtpPage');

// Supabase refuses a second code inside its minimum interval (hosted: 60 s) with a 429. The
// cooldown runs from the send this session made; a reloaded page has none, and Resend is open
// (a refusal from the server sets the wait itself).
const RESEND_COOLDOWN = 60;

/**
 * The PWA's code page, saying what the code is for and what follows, as the app's (#79). Leaving
 * it after a verified code is the root layout's job (signed in on a signed-out page → the map);
 * after "Forgot password?" the map then opens Profile's password section. The field keeps digits
 * only and submits itself at six, never twice with the same rejected code (autofill).
 */
export function VerifyOtpPage() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ email?: string; reason?: string }>();
  const email = params.email ?? '';
  const reason = codeReason(params.reason);
  const verifyOtp = useAuthStore((s) => s.verifyOtp);
  const sendEmailOtp = useAuthStore((s) => s.sendEmailOtp);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [cooldown, setCooldown] = useState(() =>
    Math.max(0, Math.ceil((lastCodeSentAt(email) + RESEND_COOLDOWN * 1000 - Date.now()) / 1000)),
  );
  /** Last code handed to `verifyOtp`, so autofill never resubmits a rejected one. */
  const attempted = useRef<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleVerify(value = code) {
    if (isVerifying || value.length < 6) return;
    attempted.current = value;
    setError(null);
    setResendSuccess(false);
    setIsVerifying(true);
    try {
      const { passwordError } = await verifyOtp(email, value);
      // The map follows a held link once it shows: the password section for the new password.
      if (reason === 'reset') holdLink('/password');
      // Signed in either way. ponytail: the browser's alert, as the app's; a toast on the map if
      // this ever shows more than for a password the server alone refuses.
      if (passwordError) {
        const why = passwordFailureReason(passwordError, t);
        window.alert(
          why
            ? t('auth.signUp.passwordNotSavedBecause', { reason: why })
            : t('auth.signUp.passwordNotSaved'),
        );
      }
    } catch (err) {
      log.warn('Verification failed', err);
      // Only a failure gives the button back: a verified code leaves this page (the root layout
      // follows the session), and the busy label stays until then, not flashing back.
      setIsVerifying(false);
      if (isOffline(err)) {
        setError(t('offline.actionUnavailable'));
      } else {
        // The digits stay: the message asks the user to check them, and a fix resubmits itself.
        setError(t('auth.verifyOtp.verifyError'));
      }
    }
  }

  // Normalized on every change, not on paste: iOS autofill, Android's clipboard chip and drag and
  // drop fill the field without a paste event. `123 456` is the same code with formatting.
  function onCodeChange(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    if (digits.length === 6 && !isVerifying && digits !== attempted.current)
      void handleVerify(digits);
  }

  async function handleResend() {
    if (cooldown > 0) return;
    setError(null);
    setResendSuccess(false);
    setIsResending(true);
    try {
      await sendEmailOtp(email);
      setResendSuccess(true);
      setCooldown(RESEND_COOLDOWN);
    } catch (err) {
      // "…you can only request this after 42 seconds.": wait out the server's own clock.
      const wait =
        err instanceof AuthApiError && err.status === 429
          ? Number(err.message.match(/(\d+) seconds?/)?.[1] ?? RESEND_COOLDOWN)
          : 0;
      if (wait) setCooldown(wait);
      else setError(t('auth.verifyOtp.resendError'));
    } finally {
      setIsResending(false);
    }
  }

  return (
    <AuthHeroLayout>
      <BaseButton
        variant="text"
        size="sm"
        className={c('back-btn')}
        onClick={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      >
        <BaseIcon name="arrow_back" size="sm" />
        {t('auth.verifyOtp.backBtn')}
      </BaseButton>
      {/* Each way to this page titled as its own: signing in, confirming, a new password. */}
      <h1 className={c('title')}>{t(CODE_TITLE[reason])}</h1>
      {/* Claims a sent code only when this session sent one; a reloaded page does not know. */}
      <p className={c('subtitle')}>
        {lastCodeSentAt(email) ? (
          <>
            {t('auth.verifyOtp.sentPrefix')} <strong className={c('email')}>{email}</strong>
            {t('auth.verifyOtp.sentSuffix')}
          </>
        ) : (
          <>
            {t('auth.verifyOtp.emailedTo')} <strong className={c('email')}>{email}</strong>.
          </>
        )}{' '}
        {t(CODE_NEXT[reason])}
      </p>

      <form
        className={c('form')}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void handleVerify();
        }}
      >
        <div className={c('field')}>
          <label htmlFor="otp-code" className={c('visually-hidden')}>
            {t('auth.verifyOtp.inputLabel')}
          </label>
          <input
            id="otp-code"
            value={code}
            onChange={(e) => onCodeChange(e.target.value)}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            className={c('input')}
            placeholder={t('auth.verifyOtp.inputPlaceholder')}
            required
          />
        </div>

        {error && (
          <p className={c('error-text')} role="alert">
            {error}
          </p>
        )}
        {resendSuccess && (
          <p className={c('success-text')} role="status">
            {t('auth.verifyOtp.resendSuccess')}
          </p>
        )}

        <BaseButton type="submit" variant="primary" disabled={isVerifying || code.length < 6}>
          {isVerifying ? t('auth.shared.sendingBtn') : t('auth.verifyOtp.verifyBtn')}
        </BaseButton>
      </form>

      <BaseButton
        variant="secondary"
        disabled={isResending || cooldown > 0}
        onClick={() => void handleResend()}
      >
        {cooldown > 0
          ? t('auth.verifyOtp.resendCountdown', { seconds: cooldown })
          : isResending
            ? t('auth.shared.sendingBtn')
            : t('auth.verifyOtp.resendBtn')}
      </BaseButton>
      <p className={c('hint')}>{t('auth.verifyOtp.noMail')}</p>
      <BaseButton
        variant="text"
        onClick={() => (router.canGoBack() ? router.back() : router.replace('/auth/sign-in'))}
      >
        {t('auth.verifyOtp.otherEmailBtn')}
      </BaseButton>
    </AuthHeroLayout>
  );
}
