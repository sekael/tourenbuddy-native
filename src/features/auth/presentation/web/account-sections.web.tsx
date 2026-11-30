import { isAuthApiError } from '@supabase/supabase-js';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { createLogger } from '@/core/logging/logger';
import { BaseButton } from '@/core/web/base-button.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { classes } from '@/core/web/classes';
import type { PasskeyItem } from '@/features/auth/data/passkeys';
import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULES,
  passwordProblem,
} from '@/features/auth/domain/credentials';

import {
  needsPasswordCode,
  passkeyErrorMessage,
  passwordErrorMessage,
  passwordProblemMessage,
} from '../auth-errors';
import { useAuthStore } from '../stores/auth-store';
import styles from './account-sections.module.css';

const log = createLogger('AccountSections');
const c = classes(styles);

/** A sign-in this long ago still proves who the user is, as in the app's password sheet. */
const RECENT_SIGN_IN_MS = 10 * 60 * 1000;

/**
 * Profile's "Set password" on the web, the app's password sheet (polish-web): a first password, or
 * a new one after a forgotten one. Unless the user signed in a moment ago, a code sent to their
 * email confirms it first. `onDone` returns to Profile with what to tell the user: saved, or that
 * it already is their password (the result they wanted either way).
 */
export function PasswordSection({ onDone }: { onDone: (message: string) => void }) {
  const { t } = useTranslation();
  const { t: tw } = useTranslation('web');
  const email = useAuthStore((s) => s.user?.email ?? '');
  const [password, setValue] = useState('');
  /** Null until a code was sent; then the code the user types. */
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const [recent] = useState(() => {
    const provenAt = useAuthStore.getState().provenAt;
    return !!provenAt && Date.now() - provenAt < RECENT_SIGN_IN_MS;
  });

  async function askForCode() {
    await useAuthStore.getState().sendPasswordCode();
    setCode('');
  }

  async function save(typed = code) {
    if (inFlight.current) return;
    setError(null);
    const problem = passwordProblem(password);
    if (problem) return setError(passwordProblemMessage(problem, t));
    if (typed !== null && typed.trim().length < 6) return setError(t('auth.password.codeMissing'));
    inFlight.current = true;
    setSaving(true);
    try {
      if (typed === null && !recent) {
        await askForCode();
        return;
      }
      await useAuthStore.getState().setPassword(password, typed?.trim() || undefined);
      onDone(tw('account.password.saved'));
    } catch (err) {
      if (isAuthApiError(err) && err.code === 'same_password') {
        onDone(tw('account.password.unchanged'));
        return;
      }
      if (typed === null && needsPasswordCode(err)) {
        try {
          await askForCode();
        } catch (sendError) {
          log.warn('Sending the password code failed', sendError);
          setError(passwordErrorMessage(sendError, t));
        }
        return;
      }
      log.warn('Setting the password failed', err);
      setError(passwordErrorMessage(err, t));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <form
      className={c('section')}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className={c('lead')}>{t('auth.password.subtitle')}</p>
      {/* The account the password belongs to: the browser saves the pair. */}
      <input
        className="visually-hidden"
        type="email"
        name="username"
        autoComplete="username"
        value={email}
        readOnly
        tabIndex={-1}
        aria-hidden="true"
      />
      <label className={c('field')}>
        <span className={c('label')}>{t('auth.password.newLabel')}</span>
        <input
          className={c('input')}
          type="password"
          name="new-password"
          autoComplete="new-password"
          // Safari's generator follows the server's rules.
          {...{ passwordrules: PASSWORD_RULES }}
          value={password}
          autoFocus
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          data-testid="password-new"
        />
      </label>
      <p className={c('hint')}>{t('auth.password.rules', { min: PASSWORD_MIN_LENGTH })}</p>
      {code !== null && (
        <>
          <p className={c('lead')}>{t('auth.password.codeSent', { email })}</p>
          <label className={c('field')}>
            <span className={c('label')}>{t('auth.password.codeLabel')}</span>
            <input
              className={c('input input--code')}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              autoFocus
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                setCode(digits);
                setError(null);
                if (digits.length === 6) void save(digits);
              }}
              data-testid="password-code"
            />
          </label>
          <BaseButton
            type="button"
            variant="text"
            size="sm"
            disabled={saving}
            onClick={() => void askForCode().catch((err) => setError(passwordErrorMessage(err, t)))}
          >
            {t('auth.password.codeResend')}
          </BaseButton>
        </>
      )}
      {error && (
        <p className={c('error')} role="alert">
          {error}
        </p>
      )}
      <BaseButton type="submit" variant="primary" disabled={saving} data-testid="password-save">
        {saving
          ? t('auth.password.savingBtn')
          : code === null && !recent
            ? t('auth.password.continueBtn')
            : t('auth.password.saveBtn')}
      </BaseButton>
    </form>
  );
}

/**
 * Profile's passkeys on the web (polish-web D6b): the account's passkeys with the day each was
 * added, delete with a confirmation in place, and add one through the browser's prompt.
 */
export function PasskeysSection() {
  const { t, i18n } = useTranslation();
  const { t: tw } = useTranslation('web');
  const [items, setItems] = useState<PasskeyItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    let open = true;
    useAuthStore
      .getState()
      .listPasskeys()
      .then(
        (list) => open && setItems(list),
        (err: unknown) => {
          log.warn('Loading the passkeys failed', err);
          if (open) setError(passkeyErrorMessage(err, t));
        },
      );
    return () => {
      open = false;
    };
  }, [t]);

  async function change(request: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setConfirming(null);
    try {
      await request();
      setItems(await useAuthStore.getState().listPasskeys());
    } catch (err) {
      log.warn('Changing the passkeys failed', err);
      setError(passkeyErrorMessage(err, t));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const name = (item: PasskeyItem) => item.name || t('auth.passkey.defaultName');
  const added = (item: PasskeyItem) =>
    new Date(item.createdAt).toLocaleString(i18n.language, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <div className={c('section')}>
      <p className={c('lead')}>{tw('account.passkeys.subtitle')}</p>
      <ul className={c('list')}>
        {items === null && !error ? (
          <li className={c('row row--muted')}>{t('common.loading')}</li>
        ) : items?.length === 0 ? (
          <li className={c('row row--muted')}>{t('auth.passkey.empty')}</li>
        ) : (
          items?.map((item) =>
            confirming === item.id ? (
              <li key={item.id} className={c('row row--confirm')}>
                <p>
                  {tw('account.passkeys.deleteMessage', { name: name(item), date: added(item) })}
                </p>
                <div className={c('actions')}>
                  <BaseButton variant="secondary" size="sm" onClick={() => setConfirming(null)}>
                    {t('auth.passkey.cancelBtn')}
                  </BaseButton>
                  <BaseButton
                    variant="danger"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void change(() => useAuthStore.getState().deletePasskey(item.id))
                    }
                  >
                    {t('auth.passkey.deleteBtn')}
                  </BaseButton>
                </div>
              </li>
            ) : (
              <li key={item.id} className={c('row')}>
                <BaseIcon name="lock" className={c('row-icon')} />
                <span className={c('row-text')}>
                  <span>{name(item)}</span>
                  <span className={c('row-sub')}>
                    {t('auth.passkey.added', { date: added(item) })}
                  </span>
                </span>
                <BaseButton
                  variant="text"
                  size="sm"
                  disabled={busy}
                  aria-label={t('auth.passkey.deleteNamed', {
                    name: name(item),
                    date: added(item),
                  })}
                  onClick={() => setConfirming(item.id)}
                >
                  {t('auth.passkey.deleteBtn')}
                </BaseButton>
              </li>
            ),
          )
        )}
      </ul>
      {error && (
        <p className={c('error')} role="alert">
          {error}
        </p>
      )}
      <BaseButton
        variant="primary"
        disabled={busy}
        onClick={() => void change(() => useAuthStore.getState().addPasskey())}
      >
        <BaseIcon name="add" />
        {busy ? t('auth.passkey.workingBtn') : t('auth.passkey.addBtn')}
      </BaseButton>
    </div>
  );
}
