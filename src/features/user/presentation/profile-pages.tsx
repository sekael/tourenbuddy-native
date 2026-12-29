import * as Application from 'expo-application';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import type { TFunction } from 'i18next';
import { useEffect, useState } from 'react';
import { AsYouType } from 'libphonenumber-js/min';
import { useTranslation } from 'react-i18next';
import { Alert, Keyboard, Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/core/adaptive/avatar';
import { Icon } from '@/core/adaptive/icon';

import {
  ListRow,
  ListSection,
  PickerRow,
  SliderRow,
  TextRow,
  ToggleRow,
} from '@/core/adaptive/list';
import { Page } from '@/core/adaptive/screen';
import { Text } from '@/core/adaptive/text';
import { claimRestored, useKeptDraft } from '@/core/drafts/drafts';
import { RestoredNotice } from '@/core/drafts/restored-notice';
import { PhoneAlreadyRegisteredError } from '@/core/exceptions';
import { env } from '@/core/env';
import { setAppLanguage } from '@/core/i18n';
import { useFormatter } from '@/core/i18n/format';
import { SUPPORTED_LOCALES } from '@/core/i18n/supported';
import { createLogger } from '@/core/logging/logger';
import { isReachable } from '@/core/offline/online';
import { color, space } from '@/core/theme/tokens';
import { formatPhoneForDisplay, normalizePhone } from '@/core/utils/phone-normalize';
import { passkeysSupported, useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import { useCalendarFeedStore } from '@/features/calendar/presentation/stores/calendar-feed-store';
import { useLimitOverrides } from '@/features/conditions/presentation/use-limits';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { useInboxAttention } from '@/features/notifications/presentation/inbox-sheet';
import { isDeletePhrase } from '@/features/user/domain/delete-phrase';
import { AVATAR_EMOJIS } from '@/features/user/domain/entities/avatar';
import { PROFILE_NAME_MAX_LENGTH } from '@/features/user/domain/entities/user-profile';
import { useNotificationsStore } from '@/features/notifications/presentation/stores/notifications-store';

import { pickAvatarPhoto } from './pick-avatar';
import { saveSetting, useUserProfileStore } from './stores/user-profile-store';
import { initialsOf, useAvatar } from './use-avatar';

const log = createLogger('Profile');

/** Signs out after this device's push token is gone, while the session can still delete it. */
export async function signOutEverywhereHere() {
  await useNotificationsStore.getState().removeThisDevice();
  await useAuthStore.getState().signOut();
}

/** The pace's range, a speed factor on every estimated time: tortoise to hare (as in the PWA). */
const PACE_MIN = 0.5;
const PACE_MAX = 1.5;
/** A typed pace ("1,2", "1.2×"), to a tenth within the range; `undefined` when it isn't one. */
export function parsePace(text: string): number | undefined {
  const value = Number(text.replace(',', '.').replace('×', '').trim());
  if (!text.trim() || !Number.isFinite(value)) return undefined;
  return Math.min(PACE_MAX, Math.max(PACE_MIN, Math.round(value * 10) / 10));
}
const formatPace = (pace: number) => `${pace.toFixed(1)}×`;
/** The pace's example: a hike of this many minutes at the standard pace. */
const PACE_EXAMPLE_MINUTES = 180;

/** The phone as the profile shows it: the number, or nothing. */
function usePhone() {
  const phone = useAuthStore((s) => s.user?.phone || null);
  const verified = useAuthStore((s) => s.user?.phone_confirmed_at != null);
  return {
    phone: phone ? formatPhoneForDisplay(`+${phone.replace(/^\+/, '')}`) || phone : null,
    verified,
  };
}

/**
 * Opens account deletion (account-deletion) with `open`, or says why it can't start here: offline,
 * or a build without the Worker. From Profile, and from the terms page for a user who would rather
 * leave than accept.
 */
export function openDeleteAccount(t: TFunction, open: () => void) {
  if (!isReachable()) {
    Alert.alert(t('user.profile.deleteAccount.offline'));
    return;
  }
  if (!env.EXPO_PUBLIC_NOTIFY_HOOK_URL) {
    Alert.alert(t('user.profile.deleteAccount.unavailable'));
    return;
  }
  open();
}

/** The deletion itself, behind its confirmation window; signs out once the account is gone. */
function useDeleteAccount() {
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState(false);

  function confirmDeleteAccount() {
    if (!isReachable()) {
      Alert.alert(t('user.profile.deleteAccount.offline'));
      return;
    }
    Alert.alert(
      t('user.profile.deleteAccount.title'),
      `${t('user.profile.deleteAccount.body')}\n\n${t('user.profile.deleteAccount.hint')}`,
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('user.profile.deleteAccount.confirmBtn'),
          style: 'destructive',
          onPress: () => void deleteAccount(),
        },
      ],
    );
  }

  async function deleteAccount() {
    setDeleting(true);
    await useNotificationsStore.getState().removeThisDevice();
    if (!(await useUserProfileStore.getState().deleteAccount())) {
      setDeleting(false);
      Alert.alert(t('user.profile.deleteAccount.failed'), undefined, [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.retry'), onPress: () => void deleteAccount() },
      ]);
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await useAuthStore.getState().signOut();
    Alert.alert(t('user.profile.deleteAccount.done'));
  }

  return { deleting, confirmDeleteAccount };
}

/**
 * The extra step before account deletion (#89): what goes, and the button only once the phrase
 * ("LÖSCHEN") is typed; it then asks once more in the confirmation window.
 */
export function DeleteAccountPage() {
  const { t } = useTranslation();
  const { deleting, confirmDeleteAccount } = useDeleteAccount();
  const [typed, setTyped] = useState('');
  const phrase = t('user.profile.deleteAccount.phrase');
  const ready = isDeletePhrase(typed, phrase);

  // The phrase complete, the keyboard goes: it covered the button the phrase just unlocked.
  useEffect(() => {
    if (ready) Keyboard.dismiss();
  }, [ready]);

  return (
    <Page
      form
      title={t('user.profile.deleteAccount.entryBtn')}
      header={
        <View style={styles.deleteHeader}>
          <Icon name="delete" size={40} color={color.error} />
          <Text>{t('user.profile.deleteAccount.body')}</Text>
          <Text style={styles.muted}>{t('user.profile.deleteAccount.hint')}</Text>
        </View>
      }
    >
      <ListSection
        title={t('user.profile.deleteAccount.typeLabel', { phrase })}
        footer={t('user.profile.deleteAccount.typeHint')}
      >
        <TextRow
          label={t('user.profile.deleteAccount.typeField')}
          placeholder={phrase}
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          onSubmit={() => ready && confirmDeleteAccount()}
        />
      </ListSection>
      <ListSection>
        <ListRow
          title={
            deleting
              ? t('user.profile.deleteAccount.deleting')
              : t('user.profile.deleteAccount.confirmBtn')
          }
          icon="delete"
          destructive
          disabled={!ready || deleting}
          onPress={confirmDeleteAccount}
        />
      </ListSection>
    </Page>
  );
}

/**
 * The Profile tab (user-profile): who the user is (as the PWA's identity card, opening the edit
 * page), the inbox, notifications, calendar sync and language, the pace, password and passkeys, the
 * guided tour and feedback, «Über» (privacy, terms, imprint, inside the app), sign-out and account
 * deletion, as iOS Settings lays such a list out.
 */
export function ProfilePage({ onPush }: { onPush: (page: string) => void }) {
  const { t, i18n } = useTranslation();
  const { formatDuration } = useFormatter();
  const profile = useUserProfileStore((s) => s.profile);
  const avatar = useAvatar(profile?.id);
  const email = useAuthStore((s) => s.user?.email);
  const { phone, verified } = usePhone();
  const attention = useInboxAttention();
  const prefs = useNotificationsStore((s) => s.prefs);
  const pushEnabled = useNotificationsStore((s) => s.pushEnabled);
  const feeds = useCalendarFeedStore((s) => s.feeds);
  const ownLimits = Object.keys(useLimitOverrides()).length > 0;

  useEffect(() => {
    void useCalendarFeedStore.getState().loadFeeds();
  }, []);

  const name = [profile?.firstName, profile?.lastName].filter(Boolean).join(' ');
  const notificationSummary =
    pushEnabled && prefs?.notifEmailEnabled
      ? 'pushAndEmail'
      : pushEnabled
        ? 'push'
        : prefs?.notifEmailEnabled
          ? 'email'
          : 'off';
  const feedProblem = feeds.some((f) => f.lastError);
  const phoneLine = phone
    ? `${phone} · ${verified ? t('user.profile.verifiedTooltip') : t('user.profile.notVerified')}`
    : t('user.profile.addPhoneBtn');

  return (
    // A form: the pace is typed in place on Android, above the keyboard (round 9).
    <Page form largeTitle title={t('user.profile.title')}>
      <ListSection>
        <ListRow
          title={name || email || ' '}
          subtitle={[name ? email : null, phoneLine].filter(Boolean).join('\n')}
          avatar={{ letters: initialsOf(name || email || '?'), ...avatar }}
          onPress={() => onPush('edit')}
        />
      </ListSection>
      <ListSection>
        <ListRow
          title={t('inbox.title')}
          icon="inbox"
          badge={attention > 9 ? '9+' : attention || undefined}
          onPress={() => router.push('/inbox')}
        />
        <ListRow
          title={t('notifications.sectionTitle')}
          icon="notifications"
          value={t(`user.profile.notificationsSummary.${notificationSummary}`)}
          onPress={() => onPush('notifications')}
        />
        <ListRow
          title={t('calendar.sync.title')}
          icon="sync_alt"
          value={
            feedProblem
              ? t('user.profile.calendarProblem')
              : t('user.profile.calendarSummary', { count: feeds.length })
          }
          onPress={() => onPush('sync')}
        />
        <PickerRow
          title={t('user.profile.languageLabel')}
          icon="language"
          value={i18n.language}
          options={SUPPORTED_LOCALES.map((l) => ({ value: l.code, label: l.label }))}
          onChange={setAppLanguage}
        />
      </ListSection>
      <ListSection
        footer={`${t('user.profile.paceHint')}\n\n${t('user.profile.paceExample', {
          standard: formatDuration(PACE_EXAMPLE_MINUTES),
          time: formatDuration(Math.round(PACE_EXAMPLE_MINUTES / (profile?.pace ?? 1))),
        })}`}
      >
        <SliderRow
          title={t('tours.route.pace')}
          icon="speed"
          minIcon="snail"
          maxIcon="cruelty_free"
          value={profile?.pace ?? 1}
          min={PACE_MIN}
          max={PACE_MAX}
          step={0.1}
          onChange={(pace) => saveSetting({ pace: Math.round(pace * 10) / 10 })}
          format={formatPace}
          // Typed too, as the limits are (round 9, F-G19-pace-no-typed-entry).
          entry={{
            text: (profile?.pace ?? 1).toFixed(1),
            hint: t('user.profile.paceEntry', {
              now: formatPace(profile?.pace ?? 1),
              min: formatPace(PACE_MIN),
              max: formatPace(PACE_MAX),
            }),
            decimal: true,
            rejected: t('user.profile.paceRejected', {
              min: formatPace(PACE_MIN),
              max: formatPace(PACE_MAX),
            }),
            onSubmit: (text) => {
              const pace = parsePace(text);
              if (pace === undefined) return false;
              void saveSetting({ pace });
            },
          }}
        />
      </ListSection>
      <ListSection footer={t('conditions.limits.entryHint')}>
        <ListRow
          title={t('conditions.limits.title')}
          icon="tune"
          value={ownLimits ? t('conditions.limits.custom') : t('conditions.limits.standard')}
          onPress={() => onPush('recommendations')}
        />
      </ListSection>
      <ListSection title={t('user.profile.accountSection')}>
        <ListRow
          title={t('auth.password.entryBtn')}
          icon="lock"
          onPress={() => router.push('/password')}
        />
        {passkeysSupported ? (
          <ListRow
            title={t('auth.passkey.entryBtn')}
            icon="badge"
            onPress={() => router.push('/passkeys')}
          />
        ) : null}
      </ListSection>
      <ListSection title={t('user.profile.helpSection')}>
        <ListRow
          title={t('conditions.score.help.title')}
          icon="help"
          onPress={() => onPush('scoring')}
        />
        <ListRow
          title={t('onboarding.tour.controls.reopen')}
          icon="explore"
          onPress={() => router.push({ pathname: '/welcome', params: { start: 'features' } })}
        />
        <ListRow
          title={t('map.overlay.feedback')}
          icon="feedback"
          onPress={() => router.push('/feedback')}
        />
      </ListSection>
      <ListSection
        title={t('user.profile.legalSection')}
        footer={t('user.profile.version', {
          version: Application.nativeApplicationVersion ?? '–',
        })}
      >
        <ListRow
          title={t('user.profile.privacy')}
          icon="privacy_tip"
          onPress={() => onPush('privacy')}
        />
        <ListRow
          title={t('user.profile.terms')}
          icon="description"
          onPress={() => onPush('terms')}
        />
        <ListRow title={t('user.profile.imprint')} icon="info" onPress={() => onPush('imprint')} />
      </ListSection>
      <ListSection>
        <ListRow
          title={t('user.profile.signOutBtn')}
          icon="logout"
          destructive
          onPress={() => void signOutEverywhereHere()}
        />
        <ListRow
          title={t('user.profile.deleteAccount.entryBtn')}
          icon="delete"
          destructive
          onPress={() => openDeleteAccount(t, () => onPush('delete'))}
        />
      </ListSection>
    </Page>
  );
}

/**
 * Who the user is (user-profile): the name their friends see, and their phone (verify it or
 * remove it, or add one), as the PWA's edit form.
 */
/** The names as kept across a restart (#40). */
export type KeptProfile = { first: string; last: string };

export function EditProfilePage({
  onDone,
  onPush,
}: {
  onDone: () => void;
  onPush: (page: string) => void;
}) {
  const { t } = useTranslation();
  const profile = useUserProfileStore((s) => s.profile);
  const { phone, verified } = usePhone();
  // Opened again after the app was closed before Save (#40): the names it had.
  const [restored] = useState(() => claimRestored<KeptProfile>('profile'));
  const [first, setFirst] = useState(restored?.first ?? profile?.firstName ?? '');
  const [last, setLast] = useState(restored?.last ?? profile?.lastName ?? '');
  const changed = first !== (profile?.firstName ?? '') || last !== (profile?.lastName ?? '');
  useKeptDraft('profile', (): KeptProfile | null => (changed ? { first, last } : null));
  const [saving, setSaving] = useState(false);
  const email = useAuthStore((s) => s.user?.email);
  const avatar = useAvatar(profile?.id);
  const [uploading, setUploading] = useState(false);
  const hasAvatar = !!(profile?.avatarPath || profile?.avatarEmoji);

  async function choosePhoto() {
    if (!isReachable()) {
      Alert.alert(t('user.avatar.offline'));
      return;
    }
    try {
      const file = await pickAvatarPhoto();
      if (!file) return;
      setUploading(true);
      await useUserProfileStore.getState().setAvatarPhoto(file);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      log.error('Avatar upload failed', error);
      Alert.alert(t('user.avatar.failed'));
    } finally {
      setUploading(false);
    }
  }

  function removeAvatar() {
    void useUserProfileStore
      .getState()
      .removeAvatar()
      .catch((error: unknown) => {
        log.error('Avatar removal failed', error);
        Alert.alert(t('user.avatar.failed'));
      });
  }

  /** Android's back on typed names asks first, as the tour and contact forms do (#100). */
  function leave() {
    if (!changed) return onDone();
    Alert.alert(t('tours.form.discardTitle'), undefined, [
      { text: t('tours.creation.keepEditing'), style: 'cancel' },
      { text: t('contacts.shared.discardBtn'), style: 'destructive', onPress: onDone },
    ]);
  }

  async function save() {
    if (!first.trim() || !last.trim()) {
      Alert.alert(t('user.profile.nameRequired'));
      return;
    }
    setSaving(true);
    try {
      await useUserProfileStore
        .getState()
        .updateProfile({ firstName: first.trim(), lastName: last.trim() });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onDone();
    } catch (error) {
      log.error('Save profile failed', error);
      Alert.alert(t('user.profile.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  function confirmRemovePhone() {
    const { hasFriendship, hasPending } = useFriendshipsStore
      .getState()
      .currentUserHasAnyRelationship();
    const warning =
      hasFriendship && hasPending
        ? t('user.profile.removePhoneBothWarning')
        : hasFriendship
          ? t('user.profile.removePhoneFriendshipWarning')
          : hasPending
            ? t('user.profile.removePhonePendingWarning')
            : null;
    Alert.alert(
      t('user.profile.removePhoneConfirmTitle'),
      [t('user.profile.removePhoneDisclaimer'), warning].filter(Boolean).join('\n\n'),
      [
        { text: t('user.profile.removePhoneCancelBtn'), style: 'cancel' },
        {
          text: t('user.profile.removePhoneConfirmBtn'),
          style: 'destructive',
          onPress: () =>
            void useUserProfileStore
              .getState()
              .deletePhone()
              .catch(() => Alert.alert(t('user.profile.removePhoneFailed'))),
        },
      ],
    );
  }

  return (
    <Page
      form
      title={t('user.profile.editBtn')}
      confirm={{ label: t('user.shared.saveBtn'), onPress: () => void save(), disabled: saving }}
      onBack={leave}
      header={
        <View style={styles.avatarHeader}>
          <Avatar
            letters={initialsOf([first, last].filter(Boolean).join(' ') || email || '?')}
            size={96}
            {...avatar}
          />
        </View>
      }
    >
      {restored ? <RestoredNotice onDiscard={onDone} /> : null}
      <ListSection title={t('user.avatar.section')} footer={t('user.avatar.hint')}>
        <ListRow
          title={uploading ? t('user.avatar.uploading') : t('user.avatar.photoBtn')}
          icon="image"
          chevron={false}
          disabled={uploading}
          onPress={() => void choosePhoto()}
        />
        <ListRow
          title={t('user.avatar.emojiBtn')}
          icon="mood"
          disabled={uploading}
          onPress={() => onPush('avatar-emoji')}
        />
        {hasAvatar ? (
          <ListRow
            title={t('user.avatar.removeBtn')}
            icon="delete"
            destructive
            disabled={uploading}
            onPress={removeAvatar}
          />
        ) : null}
      </ListSection>
      <ListSection>
        <TextRow
          label={t('user.shared.firstNameLabel')}
          placeholder={t('user.shared.firstNamePlaceholder')}
          value={first}
          onChangeText={setFirst}
          maxLength={PROFILE_NAME_MAX_LENGTH}
          autoCapitalize="words"
          textContentType="givenName"
        />
        <TextRow
          label={t('user.shared.lastNameLabel')}
          placeholder={t('user.shared.lastNamePlaceholder')}
          value={last}
          onChangeText={setLast}
          maxLength={PROFILE_NAME_MAX_LENGTH}
          autoCapitalize="words"
          textContentType="familyName"
        />
      </ListSection>
      <ListSection
        title={`${t('user.shared.phoneLabel')} ${t('user.shared.optional')}`}
        footer={t('user.profile.phoneHint')}
      >
        {phone ? (
          <ListRow
            title={phone}
            subtitle={verified ? t('user.profile.verifiedTooltip') : t('user.profile.notVerified')}
            icon={verified ? 'verified' : 'warning'}
            iconColor={verified ? color.primary : color.error}
          />
        ) : null}
        {phone && !verified ? (
          <ListRow
            title={t('user.phoneVerification.verifyBtn')}
            icon="verified"
            onPress={() => onPush('phone')}
          />
        ) : null}
        {phone ? (
          <ListRow
            title={t('user.profile.removePhoneBtn')}
            icon="delete"
            destructive
            onPress={confirmRemovePhone}
          />
        ) : (
          <ListRow
            title={t('user.profile.addPhoneBtn')}
            icon="phone"
            onPress={() => onPush('phone')}
          />
        )}
      </ListSection>
    </Page>
  );
}

/**
 * An emoji as the avatar (#90), drawn by the platform's own emoji font: the outdoors first. A tap
 * takes it and goes back.
 */
export function AvatarEmojiPage({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const current = useUserProfileStore((s) => s.profile?.avatarEmoji);

  function choose(emoji: string) {
    void Haptics.selectionAsync();
    void useUserProfileStore
      .getState()
      .setAvatarEmoji(emoji)
      .catch((error: unknown) => {
        log.error('Avatar emoji failed', error);
        Alert.alert(t('user.avatar.failed'));
      });
    onDone();
  }

  return (
    <Page
      title={t('user.avatar.emojiTitle')}
      header={
        <View style={styles.emojiHeader}>
          <View style={styles.emojiGrid} role="radiogroup" aria-label={t('user.avatar.emojiTitle')}>
            {AVATAR_EMOJIS.map((emoji) => (
              <Pressable
                key={emoji}
                role="radio"
                aria-checked={emoji === current}
                aria-label={emoji}
                onPress={() => choose(emoji)}
                style={({ pressed }) => [
                  styles.emojiCell,
                  emoji === current && styles.emojiCurrent,
                  pressed && styles.emojiPressed,
                ]}
              >
                <Text style={styles.emoji} maxFontSizeMultiplier={1}>
                  {emoji}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text variant="caption" style={[styles.muted, styles.center]}>
            {t('user.avatar.emojiHint')}
          </Text>
        </View>
      }
    />
  );
}

const RESEND_SECONDS = 60;

/**
 * Add and verify a phone number (phone-verification): the discoverability notice to accept, the
 * number, then the six-digit code from the SMS, with a resend after a minute.
 */
export function PhonePage({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const current = useAuthStore((s) => s.user?.phone || '');
  const [phone, setPhone] = useState(
    current ? formatPhoneForDisplay(`+${current.replace(/^\+/, '')}`) || `+${current}` : '',
  );
  const [understood, setUnderstood] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function send(number: string) {
    const normalized = normalizePhone(number);
    if (!normalized.ok) {
      setError(t('user.phoneVerification.invalidPhone'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const store = useUserProfileStore.getState();
      await store.checkPhoneAvailability(normalized.e164);
      await store.sendPhoneVerification(normalized.e164);
      setSentTo(normalized.e164);
      setWait(RESEND_SECONDS);
    } catch (err) {
      setError(
        err instanceof PhoneAlreadyRegisteredError
          ? t('user.phoneVerification.alreadyRegisteredError')
          : t('user.phoneVerification.sendFailed'),
      );
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (!sentTo) return;
    if (!/^\d{6}$/.test(code)) {
      setError(t('user.phoneVerification.incompleteCode'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await useUserProfileStore.getState().verifyPhone(sentTo, code);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(t('user.phoneVerification.verifiedMsg'));
      void useFriendshipsStore.getState().fetchAll();
      onDone();
    } catch {
      setError(t('user.phoneVerification.invalidCode'));
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <Page
        form
        title={t('user.phoneVerification.title')}
        confirm={{
          label: t('user.phoneVerification.verifyBtn'),
          onPress: () => void verify(),
          disabled: busy || code.length !== 6,
        }}
      >
        <ListSection
          footer={`${t('user.phoneVerification.subtitlePrefix')} ${formatPhoneForDisplay(sentTo) || sentTo}.\n\n${t('user.phoneVerification.waitHint')}`}
        >
          <TextRow
            label={t('user.phoneVerification.codeLabel')}
            placeholder={t('user.phoneVerification.codePlaceholder')}
            value={code}
            onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
            keyboardType="numeric"
            textContentType="oneTimeCode"
            maxLength={6}
            error={error ?? undefined}
            onSubmit={() => void verify()}
          />
        </ListSection>
        <ListSection>
          <ListRow
            title={
              wait > 0
                ? `${t('user.phoneVerification.resendCountdown')} ${wait} s`
                : t('user.phoneVerification.resendBtn')
            }
            icon="replay"
            chevron={false}
            disabled={wait > 0 || busy}
            onPress={() => void send(sentTo)}
          />
        </ListSection>
      </Page>
    );
  }

  return (
    <Page
      form
      title={t('user.shared.phoneLabel')}
      confirm={{
        label: t('user.phoneVerification.sendCodeBtn'),
        onPress: () => void send(phone),
        disabled: busy || !understood || !phone.trim(),
      }}
    >
      <ListSection footer={t('user.phoneVerification.smsNote')}>
        <TextRow
          label={t('user.shared.phoneLabel')}
          placeholder={t('user.shared.phonePlaceholder')}
          value={phone}
          onChangeText={(text) => {
            // Grouped as it's typed (+41 79 123 45 67), as in the PWA; a deletion stays as typed,
            // or a removed space would come straight back.
            setPhone(text.length < phone.length ? text : new AsYouType('CH').input(text));
            setError(null);
          }}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          error={error ?? undefined}
        />
      </ListSection>
      <ListSection
        title={t('friendships.verificationNotice.title')}
        footer={t('friendships.verificationNotice.body')}
      >
        <ToggleRow
          title={t('friendships.verificationNotice.acknowledge')}
          value={understood}
          onValueChange={setUnderstood}
        />
      </ListSection>
    </Page>
  );
}

const EMOJI_CELL = 52;

const styles = StyleSheet.create({
  deleteHeader: { alignItems: 'center', gap: space.xs, paddingVertical: space.sm },
  muted: { color: color.onSurfaceVariant },
  avatarHeader: { alignItems: 'center', paddingVertical: space.xs },
  center: { textAlign: 'center' },
  emojiHeader: { gap: space.xs, paddingBottom: space.sm },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.xs,
    paddingVertical: space.sm,
  },
  emojiCell: {
    width: EMOJI_CELL,
    height: EMOJI_CELL,
    borderRadius: EMOJI_CELL / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiCurrent: { backgroundColor: color.secondaryContainer },
  emojiPressed: { backgroundColor: color.secondaryContainerPressed },
  emoji: { fontSize: 30, lineHeight: 38 },
});
