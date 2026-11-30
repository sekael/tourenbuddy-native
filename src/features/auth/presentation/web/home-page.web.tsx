import { isAuthApiError } from '@supabase/supabase-js';
import { router } from 'expo-router';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { createLogger } from '@/core/logging/logger';
import { isOnline } from '@/core/offline/online';
import { BaseButton } from '@/core/web/base-button.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { classes } from '@/core/web/classes';
import { I18nT } from '@/core/web/i18n-t.web';
import {
  isEmail,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULES,
  passwordProblem,
} from '@/features/auth/domain/credentials';

import {
  passkeyErrorMessage,
  passwordProblemMessage,
  sendErrorMessage,
  signInErrorMessage,
} from '../auth-errors';
import { passkeysSupported, useAuthStore } from '../stores/auth-store';
import { AuthHeroLayout } from './auth-hero-layout.web';
import styles from './home-page.module.css';

const log = createLogger('SignInPages');
const c = classes(styles);

/**
 * `/` signed out, the app's start screen (polish-web D6): what the app is for and two doors, sign
 * in (the main one) or create an account, each its own page with its own title.
 */
export function StartPage() {
  const { t } = useTranslation();
  return (
    <AuthHeroLayout>
      <h2 className={c('title')}>{t('auth.start.title')}</h2>
      <p className={c('subtitle')}>{t('auth.start.subtitle')}</p>
      <div className={c('form')}>
        <BaseButton variant="primary" onClick={() => router.push('/auth/sign-in')}>
          {t('auth.start.signInBtn')}
        </BaseButton>
        <BaseButton variant="secondary" onClick={() => router.push('/auth/sign-up')}>
          {t('auth.start.createAccountBtn')}
        </BaseButton>
      </div>
    </AuthHeroLayout>
  );
}

/** The way back to the start page, at the top of the card. */
function BackToStart() {
  const { t } = useTranslation('web');
  return (
    <BaseButton
      variant="text"
      size="sm"
      className={c('back-btn')}
      onClick={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    >
      <BaseIcon name="arrow_back" size="sm" />
      {t('core.drawer.back')}
    </BaseButton>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className={c('field')}>
      <label htmlFor={id} className={c('label')}>
        {label}
      </label>
      {children}
    </div>
  );
}

type Way = 'password' | 'code' | 'passkey';

/**
 * Sign in, the app's (polish-web D6): email and password as one pair the browser fills and saves,
 * and below, the ways without a password: a code by email (the PWA's flow, and the way back in
 * after forgetting the password) and, on tourenbuddy.ch, a passkey.
 */
export function SignInPage() {
  const { t } = useTranslation();
  const { t: tw } = useTranslation('web');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<Way | null>(null);
  const inFlight = useRef(false);

  async function run(
    way: Way,
    request: () => Promise<void>,
    explain: (e: unknown) => string | null,
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setRunning(way);
    try {
      await request();
    } catch (err) {
      log.warn(`Signing in (${way}) failed`, err);
      setError(explain(err));
    } finally {
      inFlight.current = false;
      setRunning(null);
    }
  }

  /** The typed address, or null after saying it is not one. */
  function address() {
    const value = email.trim();
    if (isEmail(value)) return value;
    setError(t('auth.emailEntry.invalidEmail'));
    return null;
  }

  /** The app's messages name its «Code per E-Mail» button; here it is «Ohne Passwort anmelden». */
  function signInError(err: unknown) {
    if (isAuthApiError(err) && err.code === 'invalid_credentials')
      return tw('auth.signInPage.wrongCredentials');
    if (isAuthApiError(err) && err.code === 'email_not_confirmed')
      return tw('auth.signInPage.notConfirmed');
    return signInErrorMessage(err, t);
  }

  function signIn(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const value = address();
    if (!value) return;
    if (!password) return setError(t('auth.signIn.passwordRequired'));
    if (!isOnline()) return setError(tw('offline.actionUnavailable'));
    void run(
      'password',
      () => useAuthStore.getState().signInWithPassword(value, password),
      signInError,
    );
  }

  function sendCode() {
    setError(null);
    const value = address();
    if (!value) return;
    if (!isOnline()) return setError(tw('offline.actionUnavailable'));
    void run(
      'code',
      async () => {
        await useAuthStore.getState().sendEmailOtp(value);
        router.push({ pathname: '/auth/verify-otp', params: { email: value } });
      },
      (err) => sendErrorMessage(err, t),
    );
  }

  return (
    <AuthHeroLayout>
      <BackToStart />
      <h2 className={c('title')}>{t('auth.signIn.title')}</h2>
      <form className={c('form')} onSubmit={signIn} noValidate>
        <Field id="sign-in-email" label={t('auth.emailEntry.emailLabel')}>
          <input
            id="sign-in-email"
            className={c('input')}
            type="email"
            name="username"
            autoComplete="username"
            placeholder={t('auth.emailEntry.emailPlaceholder')}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(null);
            }}
          />
        </Field>
        <Field id="sign-in-password" label={t('auth.signIn.passwordLabel')}>
          <input
            id="sign-in-password"
            className={c('input')}
            type="password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError(null);
            }}
          />
        </Field>
        {error && (
          <p className={c('error-text')} role="alert">
            {error}
          </p>
        )}
        <BaseButton type="submit" variant="primary" disabled={running !== null}>
          {running === 'password' ? t('auth.signIn.signingInBtn') : t('auth.signIn.signInBtn')}
        </BaseButton>
      </form>
      <div className={c('divider')} aria-hidden="true">
        <span>{tw('auth.signInPage.or')}</span>
      </div>
      <div className={c('form')}>
        <BaseButton variant="secondary" disabled={running !== null} onClick={sendCode}>
          <BaseIcon name="mail" size="sm" />
          {running === 'code' ? t('auth.shared.sendingBtn') : tw('auth.signInPage.withoutPassword')}
        </BaseButton>
        <p className={c('hint')}>{tw('auth.signInPage.withoutPasswordHint')}</p>
        {passkeysSupported && (
          <BaseButton
            variant="secondary"
            disabled={running !== null}
            onClick={() =>
              void run(
                'passkey',
                () => useAuthStore.getState().signInWithPasskey(),
                (err) => passkeyErrorMessage(err, t),
              )
            }
          >
            <BaseIcon name="badge" size="sm" />
            {running === 'passkey' ? t('auth.signIn.signingInBtn') : tw('auth.signInPage.passkey')}
          </BaseButton>
        )}
      </div>
    </AuthHeroLayout>
  );
}

/**
 * Create account, the app's (polish-web D6): email and a new password the browser may suggest. The
 * code comes first for a new address and an existing account alike, so the page never tells
 * whether the address has an account; the password follows once the code is verified.
 */
export function SignUpPage() {
  const { t, i18n } = useTranslation();
  const { t: tw } = useTranslation('web');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const site = `https://tourenbuddy.ch${i18n.language.startsWith('de') ? '/de' : ''}`;

  async function create(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    const value = email.trim();
    setError(null);
    if (!isEmail(value)) return setError(t('auth.emailEntry.invalidEmail'));
    const problem = passwordProblem(password);
    if (problem) return setError(passwordProblemMessage(problem, t));
    if (!isOnline()) return setError(tw('offline.actionUnavailable'));
    inFlight.current = true;
    setSending(true);
    try {
      await useAuthStore.getState().signUp(value, password);
      router.push({ pathname: '/auth/verify-otp', params: { email: value } });
    } catch (err) {
      log.warn('Sending the code failed', err);
      setError(sendErrorMessage(err, t));
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return (
    <AuthHeroLayout>
      <BackToStart />
      <h2 className={c('title')}>{t('auth.signUp.title')}</h2>
      <p className={c('subtitle')}>{t('auth.signUp.subtitle')}</p>
      <form className={c('form')} onSubmit={create} noValidate>
        <Field id="sign-up-email" label={t('auth.emailEntry.emailLabel')}>
          <input
            id="sign-up-email"
            className={c('input')}
            type="email"
            name="username"
            autoComplete="username"
            placeholder={t('auth.emailEntry.emailPlaceholder')}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(null);
            }}
          />
        </Field>
        <Field id="sign-up-password" label={t('auth.password.newLabel')}>
          <input
            id="sign-up-password"
            className={c('input')}
            type="password"
            name="new-password"
            autoComplete="new-password"
            {...{ passwordrules: PASSWORD_RULES }}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError(null);
            }}
          />
        </Field>
        <p className={c('hint')}>{t('auth.password.rules', { min: PASSWORD_MIN_LENGTH })}</p>
        {error && (
          <p className={c('error-text')} role="alert">
            {error}
          </p>
        )}
        <BaseButton type="submit" variant="primary" disabled={sending}>
          {sending ? t('auth.shared.sendingBtn') : t('auth.signUp.createBtn')}
        </BaseButton>
      </form>
      {/* terms-acceptance: both documents before the address is sent. */}
      <I18nT
        keypath="terms.read"
        tag="p"
        className={c('hint')}
        slots={{
          terms: (
            <a href={`${site}/terms`} target="_blank" rel="noopener">
              {tw('terms.termsLink')}
            </a>
          ),
          privacy: (
            <a href={`${site}/privacy`} target="_blank" rel="noopener">
              {tw('terms.privacyLink')}
            </a>
          ),
        }}
      />
    </AuthHeroLayout>
  );
}
