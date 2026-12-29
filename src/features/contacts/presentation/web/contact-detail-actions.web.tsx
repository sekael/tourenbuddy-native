import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { createLogger } from '@/core/logging/logger';
import { BaseButton } from '@/core/web/base-button.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { classes } from '@/core/web/classes';
import { ErrorSnackbar } from '@/core/web/error-snackbar.web';
import { keepInView } from '@/core/web/keep-in-view.web';
import { useSnackbar } from '@/core/web/use-snackbar.web';
import type { Contact } from '@/features/contacts/domain/entities/contact';
import {
  type Relations,
  useContactsStore,
} from '@/features/contacts/presentation/stores/contacts-store';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { useUserBlocksStore } from '@/features/friendships/presentation/stores/user-blocks-store';
import { BlockConfirmDialog } from '@/features/friendships/presentation/web/block-confirm-dialog.web';

import styles from './contact-detail-actions.module.css';
import { useContactBlocked } from './use-contact-blocked.web';

const c = classes(styles);
const log = createLogger('contact-detail-actions');

/** The contact detail's footer: Delete · Block · Edit, confirmations in place of the row. */
export function ContactDetailActions({
  contact,
  linkedFriendUserId,
  onEdit,
  onDeleting,
  onDeleted,
}: {
  contact: Contact;
  linkedFriendUserId?: string | null;
  onEdit: () => void;
  /** True while a delete is in flight: the page must not offer what the delete is removing. */
  onDeleting: (deleting: boolean) => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation('web');
  const tk = t as unknown as (key: string) => string;
  const friendUserIds = useFriendshipsStore((s) => s.friendUserIds);
  // Blocked, reported, or not: said in a message. The PWA's port set it and never rendered it,
  // so a block that failed said nothing (#100).
  const snackbar = useSnackbar();
  const [blockFailed, setBlockFailed] = useState(false);
  const isBlocked = useContactBlocked(contact, linkedFriendUserId);
  const canBlock = !!linkedFriendUserId && !isBlocked;

  const [deleteState, setDeleteState] = useState<'idle' | 'checking' | 'confirm' | 'loading'>(
    'idle',
  );
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [relationships, setRelationships] = useState<Relations | null>(null);
  const [blockConfirmOpen, setBlockConfirmOpen] = useState(false);

  async function requestDelete() {
    setDeleteError(null);
    // The question comes with its answer: asked first, it stood there without the friendship
    // warning while the friends were still loading, or for good when they failed to (#100).
    // Until then the button shows that the tap arrived.
    setDeleteState('checking');
    const relations = await useContactsStore.getState().relationshipsForContact(contact.id);
    if (relations.unknown && !linkedFriendUserId) {
      setDeleteError(t('contacts.detailView.friendsUnknown'));
      setDeleteState('idle');
      return;
    }
    setRelationships(relations);
    setDeleteState('confirm');
  }

  async function confirmDelete() {
    setDeleteError(null);
    setDeleteState('loading');
    onDeleting(true);
    try {
      if (linkedFriendUserId)
        await useFriendshipsStore.getState().removeFriendship(linkedFriendUserId);
      await useContactsStore.getState().deleteContact(contact.id);
      onDeleted();
    } catch (err) {
      onDeleting(false);
      log.error('deleteContact failed', err);
      setDeleteError(t('contacts.detailView.deleteFailed'));
      setDeleteState('idle');
    }
  }

  const deleteWarning =
    relationships?.hasFriendship && relationships.hasPending
      ? 'deleteFriendAndPendingWarning'
      : relationships?.hasFriendship || linkedFriendUserId
        ? 'deleteFriendWarning'
        : relationships?.hasPending
          ? 'deletePendingWarning'
          : null;

  async function confirmBlock(reportReason: string | null) {
    // Captured before awaiting: blocking ends the friendship, so the parent clears the id meanwhile.
    const target = linkedFriendUserId;
    if (!target) return;
    setBlockConfirmOpen(false);
    const blocks = useUserBlocksStore.getState();
    setBlockFailed(false);
    try {
      await blocks.block(target);
      snackbar.show(t('blocks.snackbar.blockSuccess'));
      if (reportReason !== null) {
        await blocks.report(target, reportReason);
        snackbar.show(t('blocks.snackbar.reportSuccess'));
      }
    } catch {
      setBlockFailed(true);
      snackbar.show(t('common.actionFailed'));
    }
  }

  return (
    <div className={c('detail-actions')}>
      <ErrorSnackbar
        info={!blockFailed}
        message={snackbar.snackbar.message}
        visible={snackbar.snackbar.visible}
        onDismiss={snackbar.dismiss}
      />
      {blockConfirmOpen && canBlock ? (
        <BlockConfirmDialog
          hasFriendship={friendUserIds.has(linkedFriendUserId)}
          onCancel={() => setBlockConfirmOpen(false)}
          onConfirm={(reason) => void confirmBlock(reason)}
        />
      ) : deleteState === 'confirm' ? (
        <div
          ref={keepInView}
          className={c('delete-confirm')}
          role="group"
          aria-label={t('contacts.detailView.deleteConfirm')}
        >
          <p className={c('delete-confirm-text')}>{t('contacts.detailView.deleteConfirm')}</p>
          {deleteWarning && (
            <p className={c('delete-friend-warning')}>
              <BaseIcon name="warning" className={c('warn-icon')} />
              {tk(`contacts.detailView.${deleteWarning}`)}
            </p>
          )}
          <div className={c('delete-confirm-row')}>
            <BaseButton
              type="button"
              variant="secondary"
              size="sm"
              data-testid="delete-cancel-btn"
              onClick={() => setDeleteState('idle')}
            >
              {t('contacts.shared.cancelBtn')}
            </BaseButton>
            <BaseButton
              type="button"
              variant="danger"
              size="sm"
              data-testid="delete-confirm-btn"
              onClick={() => void confirmDelete()}
            >
              {t('contacts.detailView.deleteBtn')}
            </BaseButton>
          </div>
        </div>
      ) : (
        <>
          {deleteError && <p className={c('error-text')}>{deleteError}</p>}
          <div className={c('action-row')}>
            <BaseButton
              type="button"
              variant="danger-outline"
              size="sm"
              data-testid="delete-btn"
              disabled={deleteState !== 'idle'}
              aria-busy={deleteState !== 'idle'}
              onClick={() => void requestDelete()}
            >
              {deleteState === 'loading'
                ? t('contacts.detailView.deletingBtn')
                : t('contacts.detailView.deleteAction')}
            </BaseButton>
            {canBlock && (
              <BaseButton
                type="button"
                variant="danger-outline"
                size="sm"
                data-testid="block-btn"
                onClick={() => setBlockConfirmOpen(true)}
              >
                {t('blocks.blockAction')}
              </BaseButton>
            )}
            <BaseButton
              type="button"
              variant="secondary"
              size="sm"
              data-testid="edit-contact-btn"
              onClick={onEdit}
            >
              {t('contacts.detailView.editBtn')}
            </BaseButton>
          </div>
        </>
      )}
    </div>
  );
}
