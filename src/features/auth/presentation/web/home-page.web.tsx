import { isAuthApiError } from '@supabase/supabase-js';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { clearAccountDeleted, useAccountDeletedNotice } from '@/core/auth/account-deleted';
import { createLogger } from '@/core/logging/logger';
import { isOnline } from '@/core/offline/online';
import { BaseButton } from '@/core/web/base-button.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { classes } from '@/core/web/classes';
import { I18nT } from '@/core/web/i18n-t.web';
import { isEmail, PASSWORD_RULES, passwordProblem } from '@/features/auth/domain/credentials';

import {
  passkeyErrorMessage,
  passwordProblemMessage,
  sendErrorMessage,
  signInErrorMessage,
} from '../auth-errors';
import { passkeysSupported, useAuthStore } from '../stores/auth-store';
import type { CodeReason } from '../code-reason';
import { AuthHeroLayout } from './auth-hero-layout.web';
import styles from './home-page.module.css';
import { PasswordChecklist } from './password-checklist.web';

const log = createLogger('SignInPages');
const c = classes(styles);

/**
 * `/` signed out, the app's start screen (polish-web D6): the product name, what the app is for and
 * two doors, sign in (the main one) or create an account, each its own page with its own title.
 */
export function StartPage() {
  const { t } = useTranslation();
  const accountDeleted = useAccountDeletedNotice();
  return (
    <AuthHeroLayout brand>
      <h2 className={c('title')}>{t('auth.start.title')}</h2>
      <p className={c('subtitle')}>{t('auth.start.subtitle')}</p>
      {accountDeleted && (
        <p className={c('notice')} role="status">
          {t('user.profile.deleteAccount.done')}
        </p>
      )}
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

/**
 * The address typed on Sign in or Create account, shared between them as in the app
 * (`typedEmail`): back to the start page and through the other door, it is still there.
 */
function useTypedEmail() {
  const [email, setEmail] = useState(() => useAuthStore.getState().typedEmail ?? '');
  useEffect(() => useAuthStore.setState({ typedEmail: email }), [email]);
  return [email, setEmail] as const;
}

/**
 * The account's address, named `username` so the browser pairs it with the password. A × clears it
 * while it has focus: the address may come from the other page.
 */
function EmailField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  return (
    <Field id={id} label={t('auth.emailEntry.emailLabel')}>
      <div className={c('clearable')}>
        <input
          ref={input}
          id={id}
          className={c('input')}
          type="email"
          name="username"
          autoComplete="username"
          placeholder={t('auth.emailEntry.emailPlaceholder')}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {value && (
          <button
            type="button"
            className={c('clear')}
            aria-label={t('core.field.clear')}
            // The field keeps its focus (and a phone its keyboard) through the click.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange('');
              input.current?.focus();
            }}
          >
            <BaseIcon name="close" size="sm" />
          </button>
        )}
      </div>
    </Field>
  );
}

type Way = 'password' | 'code' | 'reset' | 'passkey';

/**
 * Sign in, the app's (#79): email and password as one pair the browser fills and saves, with
 * "Forgot password?" under it (a code signs in, then Profile's password section opens). Below,
 * the ways without a password, named by what the user does: a code by email and, on
 * tourenbuddy.ch, a passkey. No way to Create account here (owner, 2026-12-09): the start page's
 * other door is one step back, and the address goes along.
 */
export function SignInPage() {
  const { t } = useTranslation();
  const { t: tw } = useTranslation('web');
  const [email, setEmail] = useTypedEmail();
  // Moving on from the start page: its line about a deleted account has been read.
  useEffect(clearAccountDeleted, []);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<Way | null>(null);
  const inFlight = useRef(false);

  // A code screen pushed over this page leaves it mounted: back here, the buttons are free again.
  useFocusEffect(
    useCallback(() => {
      inFlight.current = false;
      setRunning(null);
    }, []),
  );

  // Only a failure frees the buttons: a success leaves the page (the session, or the code screen),
  // and its busy label stays until then instead of flashing back.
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
      inFlight.current = false;
      setRunning(null);
    }
  }

  /** The typed address, or null after saying it is not one (or that a code needs one first). */
  function address(forCode = false) {
    const value = email.trim();
    if (isEmail(value)) return value;
    setError(t(forCode && !value ? 'auth.signIn.emailFirst' : 'auth.emailEntry.invalidEmail'));
    return null;
  }

  /** The app's message says "tap"; a browser is clicked as often. */
  function signInError(err: unknown) {
    if (isAuthApiError(err) && err.code === 'invalid_credentials')
      return tw('auth.signInPage.wrongCredentials');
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

  /** An email code; `reset`: the code page then opens the password section once signed in. */
  function sendCode(reason: Extract<CodeReason, 'sign-in' | 'reset'>) {
    setError(null);
    const value = address(true);
    if (!value) return;
    if (!isOnline()) return setError(tw('offline.actionUnavailable'));
    void run(
      reason === 'reset' ? 'reset' : 'code',
      async () => {
        await useAuthStore.getState().sendEmailOtp(value);
        router.push({ pathname: '/auth/verify-otp', params: { email: value, reason } });
      },
      (err) => sendErrorMessage(err, t),
    );
  }

  return (
    <AuthHeroLayout>
      <BackToStart />
      <div className={c('heading')}>
        <h1 className={c('title')}>{t('auth.signIn.title')}</h1>
        <p className={c('subtitle')}>{t('auth.signIn.subtitle')}</p>
      </div>
      <form className={c('form')} onSubmit={signIn} noValidate>
        <EmailField
          id="sign-in-email"
          value={email}
          onChange={(value) => {
            setEmail(value);
            setError(null);
          }}
        />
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
        <BaseButton variant="text" disabled={running !== null} onClick={() => sendCode('reset')}>
          {running === 'reset' ? t('auth.shared.sendingBtn') : t('auth.signIn.forgotPasswordBtn')}
        </BaseButton>
      </form>
      <div className={c('divider')} aria-hidden="true">
        <span>{t('auth.signIn.withoutPassword')}</span>
      </div>
      <div className={c('form')}>
        <BaseButton
          variant="secondary"
          disabled={running !== null}
          onClick={() => sendCode('sign-in')}
        >
          <BaseIcon name="mail" size="sm" />
          {running === 'code' ? t('auth.shared.sendingBtn') : t('auth.signIn.emailCodeBtn')}
        </BaseButton>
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
 * Create account, the app's (#79): email and a new password the browser may suggest, its rules
 * ticked off while typing. The code comes first for a new address and an existing account alike,
 * so the page never tells whether the address has an account; the password follows once the code
 * is verified. Below, the account without a password: only the code, as signing in with one.
 */
export function SignUpPage() {
  const { t, i18n } = useTranslation();
  const { t: tw } = useTranslation('web');
  const [email, setEmail] = useTypedEmail();
  // Moving on from the start page: its line about a deleted account has been read.
  useEffect(clearAccountDeleted, []);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<'password' | 'code' | null>(null);
  const inFlight = useRef(false);
  // The legal pages of this deployment (`public/`): a preview or a release reads its own terms
  // (round 17, F-G9-legal-pages-silent: a preview linked to the terms still in force).
  const site = i18n.language.startsWith('de') ? '/de' : '';

  /** With the password, or (`withPassword` false) an account that signs in with codes only. */
  async function create(withPassword: boolean) {
    if (inFlight.current) return;
    const value = email.trim();
    setError(null);
    if (!isEmail(value)) return setError(t('auth.emailEntry.invalidEmail'));
    const problem = withPassword ? passwordProblem(password) : null;
    if (problem) return setError(passwordProblemMessage(problem, t));
    if (!isOnline()) return setError(tw('offline.actionUnavailable'));
    inFlight.current = true;
    setSending(withPassword ? 'password' : 'code');
    try {
      const store = useAuthStore.getState();
      await (withPassword ? store.signUp(value, password) : store.sendEmailOtp(value));
      router.push({ pathname: '/auth/verify-otp', params: { email: value, reason: 'sign-up' } });
    } catch (err) {
      log.warn('Sending the code failed', err);
      setError(sendErrorMessage(err, t));
      // Only a failure frees the buttons: the code screen pushed over this page keeps the busy
      // label until the user comes back (the focus effect below).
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
    <AuthHeroLayout>
      <BackToStart />
      <div className={c('heading')}>
        <h1 className={c('title')}>{t('auth.signUp.title')}</h1>
        <p className={c('subtitle')}>{t('auth.signUp.subtitle')}</p>
      </div>
      <form
        className={c('form')}
        onSubmit={(e) => {
          e.preventDefault();
          void create(true);
        }}
        noValidate
      >
        <EmailField
          id="sign-up-email"
          value={email}
          onChange={(value) => {
            setEmail(value);
            setError(null);
          }}
        />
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
        <PasswordChecklist password={password} />
        {error && (
          <p className={c('error-text')} role="alert">
            {error}
          </p>
        )}
        <BaseButton type="submit" variant="primary" disabled={sending !== null}>
          {sending === 'password' ? t('auth.shared.sendingBtn') : t('auth.signUp.createBtn')}
        </BaseButton>
      </form>
      <div className={c('form')}>
        <p className={c('hint', 'centered')}>{t('auth.signUp.withoutPassword')}</p>
        <BaseButton
          variant="secondary"
          disabled={sending !== null}
          onClick={() => void create(false)}
        >
          {sending === 'code' ? t('auth.shared.sendingBtn') : t('auth.signUp.withoutPasswordBtn')}
        </BaseButton>
      </div>
      {/* terms-acceptance: both documents before the address is sent. */}
      <I18nT
        keypath="terms.read"
        tag="p"
        className={c('hint')}
        slots={{
          terms: (
            <a href={`${site}/terms/`} target="_blank" rel="noopener">
              {tw('terms.termsLink')}
            </a>
          ),
          privacy: (
            <a href={`${site}/privacy/`} target="_blank" rel="noopener">
              {tw('terms.privacyLink')}
            </a>
          ),
        }}
      />
    </AuthHeroLayout>
  );
}
