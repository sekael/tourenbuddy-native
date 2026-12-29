import { useEffect, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { setAppLanguage } from '@/core/i18n';
import { useFormatter } from '@/core/i18n/format';
import { SUPPORTED_LOCALES } from '@/core/i18n/supported';
import { formatPhoneForDisplay } from '@/core/utils/phone-normalize';
import { AvatarBadge } from '@/core/web/avatar-badge.web';
import { BaseButton } from '@/core/web/base-button.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { classes } from '@/core/web/classes';
import { useIsDesktop } from '@/core/web/use-media-query.web';
import {
  formatPace,
  PACE_MAX,
  PACE_MIN,
  PACE_STEP,
  setPace,
  usePace,
} from '@/core/web/use-pace.web';
import { passkeysSupported } from '@/features/auth/presentation/stores/auth-store';
import { useCalendarFeedStore } from '@/features/calendar/presentation/stores/calendar-feed-store';
import { useLimitOverrides } from '@/features/conditions/presentation/use-limits';
import { useNotificationsStore } from '@/features/notifications/presentation/stores/notifications-store';
import { useNotificationCapability } from '@/features/notifications/presentation/web/use-notification-capability.web';
import { useInboxAttention } from '@/features/notifications/presentation/inbox-sheet';
import { badgeText } from '@/features/shell/presentation/web/nav-bar.web';

import { useUserProfileStore } from '../stores/user-profile-store';
import { initialsOf, useAvatar } from '../use-avatar';
import { AppUpdateNotice } from './app-update-notice.web';
import { AppVersionLine } from './app-version-line.web';
import styles from './profile-overview.module.css';
import { useFullProfile } from './use-full-profile.web';

const c = classes(styles);

export type ProfileSection =
  'edit' | 'notifications' | 'calendar' | 'recommendations' | 'scoring' | 'password' | 'passkeys';

/** The profile at a glance: who you are, each setting's state, one tap to the section that changes it. */
export function ProfileOverview({
  onOpen,
  onOpenInbox,
  onOpenFeedback,
  onShowTour,
  onSignOut,
  onDeleteAccount,
}: {
  onOpen: (section: ProfileSection) => void;
  /** The inbox and feedback live in Profile, as in the app (polish-web). */
  onOpenInbox?: () => void;
  onOpenFeedback?: () => void;
  onShowTour: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => void;
}) {
  const { t, i18n } = useTranslation('web');
  // The app's own copy for what the app has and the PWA had not (polish-web).
  const { t: ta } = useTranslation();
  const attention = badgeText(useInboxAttention());
  const pace = usePace();
  const { formatDuration } = useFormatter();
  const tk = t as unknown as (key: string, params?: Record<string, unknown>) => string;
  const isDesktop = useIsDesktop();
  const full = useFullProfile();
  const avatar = useAvatar(useUserProfileStore((s) => s.profile?.id));
  const prefs = useNotificationsStore((s) => s.prefs);
  const pushEnabled = useNotificationsStore((s) => s.pushEnabled);
  const permission = useNotificationsStore((s) => s.permission);
  const feeds = useCalendarFeedStore((s) => s.feeds);
  const { pushSupported } = useNotificationCapability();
  const ownLimits = Object.keys(useLimitOverrides()).length > 0;

  const email = full?.email ?? '';
  const displayName =
    [full?.firstName, full?.lastName].filter(Boolean).join(' ') || email || 'User';
  const phone = full?.phoneNumber;
  const displayPhone = phone ? formatPhoneForDisplay(phone) || phone : null;
  const localeIndex = SUPPORTED_LOCALES.findIndex((l) => l.code === i18n.language);
  // The legal pages of this deployment (`public/`): a preview or a release reads its own terms
  // (round 17, F-G9-legal-pages-silent: a preview linked to the terms still in force).
  const site = i18n.language.startsWith('de') ? '/de' : '';
  const navRow = (
    icon: string,
    label: string,
    onClick: (() => void) | undefined,
    extra?: { value?: string; badge?: string | null; tour?: string; testId?: string },
  ) => (
    <li>
      <button
        type="button"
        className={c('row row--nav')}
        data-tour={extra?.tour}
        data-testid={extra?.testId}
        onClick={onClick}
      >
        <BaseIcon name={icon} className={c('row-icon')} />
        <span className={c('row-text')}>
          <span className={c('row-label')}>
            {label}
            {extra?.badge && <span className="visually-hidden">, {extra.badge}</span>}
          </span>
          {extra?.value !== undefined && <span className={c('row-value')}>{extra.value}</span>}
        </span>
        {extra?.badge && (
          <span className={c('count')} aria-hidden="true">
            {extra.badge}
          </span>
        )}
        <BaseIcon name="chevron_right" className={c('chevron')} />
      </button>
    </li>
  );
  const linkRow = (icon: string, label: string, href: string) => (
    <li>
      <a className={c('row row--nav')} href={href} target="_blank" rel="noopener">
        <BaseIcon name={icon} className={c('row-icon')} />
        <span className={c('row-text')}>
          <span className={c('row-label')}>{label}</span>
        </span>
        <BaseIcon name="open_in_new" className={c('chevron')} />
      </a>
    </li>
  );

  const notificationsValue = (() => {
    if (!prefs) return '';
    const push = pushEnabled && pushSupported && permission !== 'denied';
    const mail = prefs.notifEmailEnabled;
    const key = push && mail ? 'pushAndEmail' : push ? 'push' : mail ? 'email' : 'off';
    return tk(`user.profile.notificationsSummary.${key}`);
  })();
  const calendarProblem = feeds.some((f) => f.lastError);
  const calendarValue = calendarProblem
    ? t('user.profile.calendarProblem')
    : t('user.profile.calendarSummary', { count: feeds.length });

  useEffect(() => {
    if (!useNotificationsStore.getState().prefs) void useNotificationsStore.getState().loadPrefs();
    void useCalendarFeedStore.getState().loadFeeds();
  }, []);

  return (
    <div className={c('overview')}>
      <AppUpdateNotice />

      <button
        type="button"
        className={c('identity')}
        data-testid="edit-profile-btn"
        data-tour="phone-verification"
        title={isDesktop ? t('user.profile.editBtn') : undefined}
        onClick={() => onOpen('edit')}
      >
        <AvatarBadge letters={initialsOf(displayName)} {...avatar} />
        <span className={c('identity-text')}>
          <span className={c('name')}>{displayName}</span>
          <span className={c('secondary-text')}>{email}</span>
          <span className={c('phone secondary-text')} data-testid="phone-status">
            {displayPhone ? (
              <>
                <span>{displayPhone}</span>
                {full?.phoneVerified ? (
                  <>
                    <BaseIcon name="verified" className={c('verified-icon')} />
                    <span className="visually-hidden">{t('user.profile.verifiedTooltip')}</span>
                  </>
                ) : (
                  <span className={c('badge badge--alert')}>{t('user.profile.notVerified')}</span>
                )}
              </>
            ) : (
              <span className={c('badge')}>{t('user.profile.addPhoneBtn')}</span>
            )}
          </span>
        </span>
        <BaseIcon name="chevron_right" className={c('chevron')} />
      </button>

      <ul className={c('group')}>
        {onOpenInbox &&
          navRow('inbox', t('inbox.title'), onOpenInbox, {
            badge: attention,
            tour: 'profile-inbox',
            testId: 'profile-inbox',
          })}
        {navRow('notifications', t('notifications.sectionTitle'), () => onOpen('notifications'), {
          value: notificationsValue,
          tour: 'notifications',
        })}
        {navRow('sync_alt', t('calendar.sync.title'), () => onOpen('calendar'), {
          value: calendarValue,
          tour: 'calendar-sync',
        })}
        <li className={c('row row--language')}>
          <BaseIcon name="language" className={c('row-icon')} />
          <span id="profile-language-label" className={c('row-label')}>
            {t('user.profile.languageLabel')}
          </span>
          <div
            className={c('language')}
            role="group"
            aria-labelledby="profile-language-label"
            data-tab-indicator
            style={
              {
                '--tab-index': localeIndex,
                '--tab-count': SUPPORTED_LOCALES.length,
              } as CSSProperties
            }
          >
            {SUPPORTED_LOCALES.map((loc) => (
              <button
                key={loc.code}
                type="button"
                aria-pressed={i18n.language === loc.code}
                onClick={() => setAppLanguage(loc.code)}
              >
                {loc.label}
              </button>
            ))}
          </div>
        </li>
      </ul>

      <div>
        <ul className={c('group')}>
          <li className={c('row row--pace')}>
            <BaseIcon name="speed" className={c('row-icon')} />
            <label htmlFor="profile-pace" className={c('row-label')}>
              {ta('tours.route.pace')}
            </label>
            <span className={c('pace-control')}>
              <BaseIcon name="snail" className={c('pace-end')} />
              <input
                id="profile-pace"
                className={c('pace')}
                type="range"
                value={pace}
                min={PACE_MIN}
                max={PACE_MAX}
                step={PACE_STEP}
                aria-valuetext={formatPace(pace)}
                onChange={(e) => setPace(Number(e.target.value))}
              />
              <BaseIcon name="cruelty_free" className={c('pace-end')} />
              <output htmlFor="profile-pace" className={c('pace-value')}>
                {formatPace(pace)}
              </output>
            </span>
          </li>
        </ul>
        <p className={c('group-footer')}>{ta('user.profile.paceHint')}</p>
        <p className={c('group-footer')} data-testid="pace-example">
          {ta('user.profile.paceExample', {
            standard: formatDuration(180),
            time: formatDuration(Math.round(180 / pace)),
          })}
        </p>
      </div>

      <div>
        <ul className={c('group')}>
          {navRow('tune', ta('conditions.limits.title'), () => onOpen('recommendations'), {
            value: ownLimits ? ta('conditions.limits.custom') : ta('conditions.limits.standard'),
            tour: 'recommendations',
            testId: 'profile-recommendations',
          })}
        </ul>
        <p className={c('group-footer')}>{ta('conditions.limits.entryHint')}</p>
      </div>

      <div>
        <h2 className={c('group-title')}>{ta('user.profile.accountSection')}</h2>
        <ul className={c('group')}>
          {navRow('lock', t('account.password.title'), () => onOpen('password'), {
            testId: 'profile-password',
          })}
          {passkeysSupported &&
            navRow('badge', ta('auth.passkey.entryBtn'), () => onOpen('passkeys'), {
              testId: 'profile-passkeys',
            })}
        </ul>
      </div>

      <div>
        <h2 className={c('group-title')}>{ta('user.profile.helpSection')}</h2>
        <ul className={c('group')}>
          {navRow('help', ta('conditions.score.help.title'), () => onOpen('scoring'), {
            testId: 'profile-scoring',
          })}
          {navRow('explore', t('onboarding.tour.controls.reopen'), onShowTour)}
          {onOpenFeedback &&
            navRow('feedback', t('map.overlay.feedback'), onOpenFeedback, {
              testId: 'profile-feedback',
            })}
        </ul>
      </div>

      <div>
        <h2 className={c('group-title')}>{ta('user.profile.legalSection')}</h2>
        <ul className={c('group')}>
          {linkRow('privacy_tip', ta('user.profile.privacy'), `${site}/privacy/`)}
          {linkRow('description', ta('user.profile.terms'), `${site}/terms/`)}
          {linkRow('info', ta('user.profile.imprint'), `${site}/imprint/`)}
        </ul>
      </div>

      <BaseButton variant="secondary" className={c('sign-out')} onClick={onSignOut}>
        <BaseIcon name="logout" />
        {t('user.profile.signOutBtn')}
      </BaseButton>

      <BaseButton
        variant="text"
        className={c('delete-account')}
        data-testid="delete-account-btn"
        onClick={onDeleteAccount}
      >
        {t('user.profile.deleteAccount.entryBtn')}
      </BaseButton>

      <AppVersionLine />
    </div>
  );
}
