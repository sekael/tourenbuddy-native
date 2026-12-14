import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { createLogger } from '@/core/logging/logger';
import { isReachable } from '@/core/offline/online';
import { AvatarBadge } from '@/core/web/avatar-badge.web';
import { BaseButton } from '@/core/web/base-button.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { classes } from '@/core/web/classes';
import { AVATAR_EMOJIS } from '@/features/user/domain/entities/avatar';

import { useUserProfileStore } from '../stores/user-profile-store';
import { initialsOf, useAvatar } from '../use-avatar';
import styles from './avatar-editor.module.css';

const c = classes(styles);
const log = createLogger('AvatarEditor');

/** A profile picture's side in pixels, as the apps upload it. */
const SIDE = 256;

/** The centre square of a picked image, scaled to 256 px, as a JPEG. */
async function scaleToAvatar(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const crop = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas to scale the picture on');
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    bitmap,
    (bitmap.width - crop) / 2,
    (bitmap.height - crop) / 2,
    crop,
    crop,
    0,
    0,
    SIDE,
    SIDE,
  );
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the picture'))),
      'image/jpeg',
      0.85,
    ),
  );
}

/**
 * The profile picture on the web's edit form (#90): a photo from the computer or phone, an emoji,
 * or back to the initials. Each change is saved at once, apart from the form's Save.
 */
export function AvatarEditor({
  name,
  onError,
}: {
  name: string;
  onError: (message: string) => void;
}) {
  // The app's own copy: the PWA had no avatars.
  const { t } = useTranslation();
  const profile = useUserProfileStore((s) => s.profile);
  const look = useAvatar(profile?.id);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const hasAvatar = !!(profile?.avatarPath || profile?.avatarEmoji);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      log.error('Avatar change failed', error);
      onError(t('user.avatar.failed'));
    } finally {
      setBusy(false);
    }
  }

  function onFile(file: File | undefined) {
    if (input.current) input.current.value = '';
    if (!file) return;
    if (!isReachable()) {
      onError(t('user.avatar.offline'));
      return;
    }
    void run(async () => useUserProfileStore.getState().setAvatarPhoto(await scaleToAvatar(file)));
  }

  return (
    <div className={c('avatar-editor')} data-testid="avatar-editor">
      <span className={c('title')}>{t('user.avatar.section')}</span>
      <div className={c('row')}>
        <AvatarBadge letters={initialsOf(name || '?')} size={72} {...look} />
        <div className={c('actions')}>
          <BaseButton
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            data-testid="avatar-photo"
            onClick={() => input.current?.click()}
          >
            <BaseIcon name="image" size="sm" />
            {busy ? t('user.avatar.uploading') : t('user.avatar.photoBtn')}
          </BaseButton>
          <BaseButton
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            aria-expanded={picking}
            data-testid="avatar-emoji"
            onClick={() => setPicking(!picking)}
          >
            <BaseIcon name="mood" size="sm" />
            {t('user.avatar.emojiBtn')}
          </BaseButton>
          {hasAvatar && (
            <BaseButton
              type="button"
              variant="text"
              size="sm"
              disabled={busy}
              data-testid="avatar-remove"
              onClick={() => void run(() => useUserProfileStore.getState().removeAvatar())}
            >
              {t('user.avatar.removeBtn')}
            </BaseButton>
          )}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        data-testid="avatar-file"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      {picking && (
        <div className={c('emojis')} role="radiogroup" aria-label={t('user.avatar.emojiTitle')}>
          {AVATAR_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              role="radio"
              aria-checked={emoji === profile?.avatarEmoji}
              aria-label={emoji}
              className={c('emoji', { 'emoji--current': emoji === profile?.avatarEmoji })}
              disabled={busy}
              onClick={() => {
                setPicking(false);
                void run(() => useUserProfileStore.getState().setAvatarEmoji(emoji));
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
      <p className={c('hint')}>{t('user.avatar.hint')}</p>
    </div>
  );
}
