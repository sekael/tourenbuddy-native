import { useEffect, useRef, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { isRestoring } from '@/core/drafts/drafts';
import {
  DuplicateContactAcrossContactsError,
  userErrorKey,
  VCardImportError,
} from '@/core/exceptions';
import { createLogger } from '@/core/logging/logger';
import { normalizePhone } from '@/core/utils/phone-normalize';
import { AdaptiveOverlay } from '@/core/web/adaptive-overlay.web';
import { AvatarBadge } from '@/core/web/avatar-badge.web';
import { BaseButton } from '@/core/web/base-button.web';
import { BaseIcon } from '@/core/web/base-icon.web';
import { BaseTooltip } from '@/core/web/base-tooltip.web';
import { classes } from '@/core/web/classes';
import { ErrorSnackbar } from '@/core/web/error-snackbar.web';
import { Transition } from '@/core/web/transition.web';
import { useIsDesktop } from '@/core/web/use-media-query.web';
import { useReactive } from '@/core/web/use-reactive.web';
import { useSnackbar } from '@/core/web/use-snackbar.web';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import {
  formatPhoneDisplay,
  getPrimaryPhone,
  resolveContactName,
  type Contact,
} from '@/features/contacts/domain/entities/contact';
import { phoneKey } from '@/features/contacts/presentation/contact-links';
import {
  importContacts,
  type ImportResult,
  type ParsedImportItem,
} from '@/features/contacts/presentation/import-contacts';
import {
  useContactsStore,
  type PhoneEntry,
} from '@/features/contacts/presentation/stores/contacts-store';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';
import { useUserBlocksStore } from '@/features/friendships/presentation/stores/user-blocks-store';
import { ConnectPrompt } from '@/features/friendships/presentation/web/connect-prompt.web';
import { initialsOf, useAvatars } from '@/features/user/presentation/use-avatar';

import { ContactDetailActions } from './contact-detail-actions.web';
import {
  ContactDetailView,
  type ContactDetailHandle,
  type DetailMode,
} from './contact-detail-view.web';
import { ContactForm, type ContactFormData, type ContactFormHandle } from './contact-form.web';
import { ContactImportHelp } from './contact-import-help.web';
import { isContactPickerSupported, parseVCardFile, pickContacts } from './contact-picker.web';
import styles from './contacts-list-sheet.module.css';
import { useDismissedConnectPrompts } from './use-dismissed-connect-prompts.web';
import { usePhoneDirectory } from './use-phone-directory.web';

const c = classes(styles);
const log = createLogger('contacts-list-sheet');
type ViewState = 'list' | 'detail' | 'add';

/** Contacts: the list, one contact (view/edit), and adding (form or import). */
export function ContactsListSheet({
  initialContactId,
  demoContacts = null,
  onClose,
  onOpenFriendRequests,
  onShowFriendTours,
}: {
  /** When given, opens that contact's detail. */
  initialContactId?: string | null;
  /** The app tour's examples for an empty list (#38): non-null only while the tour runs. */
  demoContacts?: { id: string; name: string; phone: string }[] | null;
  onClose: () => void;
  onOpenFriendRequests: () => void;
  onShowFriendTours: (userId: string) => void;
}) {
  'use no memo';
  const { t } = useTranslation('web');
  const contacts = useContactsStore((s) => s.contacts);
  const isLoading = useContactsStore((s) => s.isLoading);
  const friendUserIds = useFriendshipsStore((s) => s.friendUserIds);
  const incoming = useFriendshipsStore((s) => s.incoming);
  const blockedPhones = useUserBlocksStore((s) => s.blockedPhones);
  const callerPhoneVerified = useAuthStore((s) => s.user?.phone_confirmed_at != null);
  const isDesktop = useIsDesktop();
  const contactsStore = () => useContactsStore.getState();
  const pendingIncomingCount = incoming.filter((r) => r.status === 'pending').length;

  const s = useReactive(() => ({
    viewState: 'list' as ViewState,
    selectedId: null as string | null,
    // Edit mode lives here so it survives the sheet → full-screen page swap.
    detailEditMode: 'view' as DetailMode,
    detailSaving: false,
    // A delete in flight: the friendship goes first, so its connect card must not show meanwhile.
    deleting: false,
    addViewState: 'form' as 'form' | 'import-results',
    importResults: [] as ImportResult[],
    duplicateConflict: null as Contact | 'generic' | null,
    // The contact that already holds the form's number, when "Send request" is the path taken.
    connectConflict: null as Contact | null,
    addError: null as string | null,
    isAddLoading: false,
    manualPromptUserId: null as string | null,
    manualPromptDismissed: false,
    importRowMatches: [] as string[][],
  }));
  const detailRef = useRef<ContactDetailHandle>(null);
  const addFormRef = useRef<ContactFormHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const phoneDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [phoneToUserIdMap, setPhoneToUserIdMap] = usePhoneDirectory(contacts, callerPhoneVerified);
  const { isDismissed, dismiss } = useDismissedConnectPrompts();
  const snackbar = useSnackbar();

  // A new contact left by a reload (#40): its form opens again (it takes its values itself).
  useEffect(() => {
    if (isRestoring('contact-new')) openAdd();
  }, []);

  // Opens the given contact once it is loaded.
  useEffect(() => {
    if (
      initialContactId &&
      s.viewState === 'list' &&
      contacts.some((x) => x.id === initialContactId)
    ) {
      s.selectedId = initialContactId;
      // A contact's edit left by a reload (#40) opens as that edit, never as its page first.
      if (isRestoring('contact-edit')) s.detailEditMode = 'edit';
      s.viewState = 'detail';
    }
  }, [initialContactId, contacts]);

  const liveContact = s.selectedId ? (contacts.find((x) => x.id === s.selectedId) ?? null) : null;
  // A contact deleted meanwhile returns to the list (the one selected now: opened on mount above,
  // it is not this render's).
  useEffect(() => {
    if (s.viewState === 'detail' && !contacts.some((x) => x.id === s.selectedId)) {
      s.viewState = 'list';
      s.selectedId = null;
    }
  }, [liveContact]);

  // What is on screen: a contact that is gone (deleted here, or elsewhere meanwhile) shows the
  // list in the same render. The effect above only follows a frame later, and that frame had no
  // title and no content (#100).
  const view = s.viewState === 'detail' && !liveContact ? 'list' : s.viewState;
  const sheetTitle =
    view === 'add'
      ? t('contacts.addDialog.title')
      : view === 'detail'
        ? liveContact
          ? resolveContactName(liveContact)
          : undefined
        : t('contacts.list.title');

  // On phones a data-entry surface (the add form, a contact in edit mode) is a full-screen page.
  const addFormPage = view === 'add' && s.addViewState === 'form';
  const detailEditPage = view === 'detail' && s.detailEditMode === 'edit';
  const contactPage = !isDesktop && (addFormPage || detailEditPage);
  const importSummary = {
    imported: s.importResults.filter((r) => r.status === 'imported').length,
    phoneDuplicate: s.importResults.filter((r) => r.skipReason === 'phoneDuplicate').length,
    nameDuplicate: s.importResults.filter((r) => r.skipReason === 'nameDuplicate').length,
    unparseable: s.importResults.filter((r) => r.skipReason === 'unparseable').length,
  };

  const friendContactIds = new Set<string>();
  /** A friend contact's user, for their picture or emoji (#90). */
  const friendOfContact = new Map<string, string>();
  const blockedContactIds = new Set<string>();
  for (const contact of contacts)
    for (const m of contact.contactMethods) {
      if (m.methodType !== 'phone') continue;
      const phone = phoneKey(m.value);
      const uid = phoneToUserIdMap.get(phone);
      if (uid && friendUserIds.has(uid)) {
        friendContactIds.add(contact.id);
        friendOfContact.set(contact.id, uid);
      }
      if (blockedPhones.has(phone)) blockedContactIds.add(contact.id);
    }
  const avatarOf = useAvatars([...friendOfContact.values()]);

  const phonesOf = (contact: Contact) =>
    contact.contactMethods.filter((m) => m.methodType === 'phone').map((m) => phoneKey(m.value));
  const hasPendingTo = (uid: string) =>
    useFriendshipsStore
      .getState()
      .outgoing.some((r) => r.toUserId === uid && r.status === 'pending');
  // Linked friend (drives the delete disclaimer) and the user to connect with.
  const detailLinkedFriendUserId = liveContact
    ? (phonesOf(liveContact)
        .map((p) => phoneToUserIdMap.get(p))
        .find((uid): uid is string => !!uid && friendUserIds.has(uid)) ?? null)
    : null;
  // A pending request stays here as "sent" (ConnectPrompt): dropping the user made the prompt vanish on send.
  const detailViewMatchedUserId =
    liveContact && callerPhoneVerified
      ? (phonesOf(liveContact)
          .map((p) => phoneToUserIdMap.get(p))
          .find((uid): uid is string => !!uid && !friendUserIds.has(uid)) ?? null)
      : null;

  function openDetail(contact: Contact) {
    s.selectedId = contact.id;
    s.detailEditMode = 'view';
    s.viewState = 'detail';
  }

  function openAdd() {
    s.addError = null;
    s.duplicateConflict = null;
    s.importResults = [];
    s.addViewState = 'form';
    s.viewState = 'add';
  }

  function backToList() {
    s.viewState = 'list';
    s.selectedId = null;
    s.detailEditMode = 'view';
    s.connectConflict = null;
    s.deleting = false;
  }

  function handleClose() {
    if (s.viewState !== 'list') backToList();
    else onClose();
  }

  // Top-left control of the full-screen page: cancels a contact's edit, or leaves the add form.
  function handlePageBack() {
    if (detailEditPage) detailRef.current?.cancelEdit();
    else backToList();
  }

  const commitDetailEdits = () => detailRef.current?.commitPendingEdits() ?? Promise.resolve();

  // ── A new contact reusing a phone already on another contact
  function editConflictingContact() {
    const conflict = s.duplicateConflict;
    if (!conflict || conflict === 'generic') return;
    s.duplicateConflict = null;
    openDetail(conflict);
    s.detailEditMode = 'edit';
  }

  const phoneConflictOf = (data: ContactFormData) =>
    data.phones
      .map((p: PhoneEntry) => contactsStore().findContactByMethodValue('phone', p.value))
      .find(Boolean);

  async function persistNewContact(data: ContactFormData) {
    const conflict = phoneConflictOf(data);
    if (conflict) {
      s.duplicateConflict = conflict;
      throw new DuplicateContactAcrossContactsError();
    }
    s.isAddLoading = true;
    s.addError = null;
    try {
      await contactsStore().addContact(
        data.firstName,
        data.lastName,
        data.displayName,
        data.phones,
      );
    } catch (err) {
      // Slipped past the pre-check (stale cache, race): a generic disclaimer, discard only.
      if (err instanceof DuplicateContactAcrossContactsError) s.duplicateConflict = 'generic';
      // The app's words, never the error's own: that can be the server's (#100, C13).
      else s.addError = t(userErrorKey(err) ?? 'contacts.addDialog.addError');
      throw err;
    } finally {
      s.isAddLoading = false;
    }
  }

  async function handleAddSubmit(data: ContactFormData) {
    try {
      await persistNewContact(data);
      backToList();
    } catch {
      // persistNewContact set addError / duplicateConflict
    }
  }

  async function commitAddFormForConnect() {
    if (!addFormRef.current) return;
    s.connectConflict = null;
    await persistNewContact(addFormRef.current.validateAndCollect());
  }

  // "Send request" before the send: a number already on a contact saves nothing; the request goes
  // out from that contact (handleAddConnectSent opens it) and the form is dropped.
  async function prepareAddFormForConnect() {
    if (!addFormRef.current) return;
    const data = addFormRef.current.validateAndCollect();
    s.connectConflict = phoneConflictOf(data) ?? null;
    if (!s.connectConflict) await persistNewContact(data);
  }

  // The prompt's send or its "save only": the form is dropped either way; a sent request says so on
  // the list, as the contact page's card does (the new row carries no mark of it).
  function handleAddConnectDone(sent: boolean) {
    s.manualPromptDismissed = true;
    const existing = s.connectConflict;
    if (existing) {
      s.connectConflict = null;
      openDetail(existing);
      return;
    }
    backToList();
    if (sent) snackbar.show(t('friendships.requestSent'));
  }

  /** A duplicate skip outranks a phone complaint: nothing was attempted, nothing was rejected. */
  const showsRawPhones = (r: ImportResult) =>
    r.rawPhoneNumbers.length > 0 &&
    r.skipReason !== 'nameDuplicate' &&
    r.skipReason !== 'phoneDuplicate';

  /** Skipped: nothing was created (error tone); imported: only these numbers were dropped. */
  function rawPhoneSummary(r: ImportResult) {
    const [first, ...rest] = r.rawPhoneNumbers;
    const extra = rest.length
      ? ` ${t('contacts.addDialog.extraPhones', { count: rest.length })}`
      : '';
    const label =
      r.status === 'imported'
        ? t('contacts.addDialog.discardedPhones')
        : t('contacts.list.invalidPhoneWarning');
    return `${label}: ${first}${extra}`;
  }

  async function processImportedContacts(items: ParsedImportItem[]) {
    const results = await importContacts(items);
    s.importResults = results;
    s.addViewState = 'import-results';
    // Connect prompts per imported row (only with a verified phone).
    if (!callerPhoneVerified) return;
    const uniquePhones = [...new Set(items.flatMap((i) => i.phones.map((p) => p.value)))].filter(
      Boolean,
    );
    if (!uniquePhones.length) return;
    const matches = await useFriendshipsStore.getState().findUsersByPhones(uniquePhones);
    const map = new Map(phoneToUserIdMap);
    for (const m of matches) map.set(m.phone, m.userId);
    setPhoneToUserIdMap(map);
    const friends = useFriendshipsStore.getState().friendUserIds;
    s.importRowMatches = results.map((r) => {
      const match = r.primaryPhone ? map.get(r.primaryPhone) : undefined;
      return match && !friends.has(match) ? [match] : [];
    });
  }

  async function handleContactPickerImport() {
    s.isAddLoading = true;
    s.addError = null;
    try {
      await processImportedContacts(await pickContacts());
    } catch (err) {
      log.error('contact import failed', err);
      s.addError = t(userErrorKey(err) ?? 'contacts.addDialog.importError');
    } finally {
      s.isAddLoading = false;
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    s.isAddLoading = true;
    s.addError = null;
    try {
      await processImportedContacts(await parseVCardFile(file));
    } catch (err) {
      // A validated failure names its cause; an I/O rejection stays generic. The form stays.
      s.addError =
        err instanceof VCardImportError
          ? (t as unknown as (k: string) => string)(`contacts.addDialog.fileError.${err.reason}`)
          : t('contacts.addDialog.fileImportError');
    } finally {
      s.isAddLoading = false;
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  function switchAddToForm() {
    s.addViewState = 'form';
    s.importResults = [];
    s.addError = null;
    s.manualPromptUserId = null;
    s.manualPromptDismissed = false;
  }

  // ── Connect prompt for the manual form
  async function lookupPhoneForPrompt(phone: string) {
    const result = normalizePhone(phone);
    if (!callerPhoneVerified || !result.ok) {
      s.manualPromptUserId = null;
      return;
    }
    const uid = await useFriendshipsStore.getState().findUserByPhone(result.e164);
    s.manualPromptUserId =
      !uid || useFriendshipsStore.getState().friendUserIds.has(uid) || hasPendingTo(uid)
        ? null
        : uid;
  }

  function onFormPhoneInput(phone: string) {
    s.manualPromptDismissed = false;
    if (phoneDebounce.current) clearTimeout(phoneDebounce.current);
    phoneDebounce.current = setTimeout(() => void lookupPhoneForPrompt(phone), 400);
  }
  useEffect(
    () => () => {
      if (phoneDebounce.current) clearTimeout(phoneDebounce.current);
    },
    [],
  );

  // An empty list during the app tour shows examples; the tour's spotlight takes them in with the
  // add button (the first `add-contact` anchor in the page).
  const demo = !isLoading && contacts.length === 0 ? demoContacts : null;
  const listView = (
    <div key="list" className={c('list-view')} data-tour={demo ? 'add-contact' : undefined}>
      <div className={c('list-actions-row')}>
        <BaseButton
          variant="secondary"
          size="sm"
          data-tour="add-contact"
          data-testid="add-contact-btn"
          onClick={openAdd}
        >
          <BaseIcon name="person_add" size="sm" />
          {t('contacts.list.addBtn')}
        </BaseButton>
        {/* Always rendered (discoverability, onboarding waypoint); disabled until the phone is verified. */}
        <BaseTooltip text={t('friendships.verifyPhoneHint')} disabled={callerPhoneVerified}>
          <BaseButton
            variant="secondary"
            size="sm"
            data-tour="open-friend-requests"
            disabled={!callerPhoneVerified}
            aria-disabled={!callerPhoneVerified}
            onClick={onOpenFriendRequests}
          >
            <BaseIcon name="group" size="sm" />
            {t('friendships.friendsListLink')}
            {pendingIncomingCount > 0 && <span className={c('badge')}>{pendingIncomingCount}</span>}
          </BaseButton>
        </BaseTooltip>
      </div>

      <div className={c('contacts-content')} data-tour="contacts">
        {/* Only the first load: a reload after a save or a delete replaced the whole list with
            this line for a frame (#100). */}
        {isLoading && contacts.length === 0 ? (
          <div className={c('loading-text')}>{t('contacts.list.loading')}</div>
        ) : demo ? (
          <>
            <ul className={c('contacts-list')} aria-label={t('onboarding.demo.label')}>
              {demo.map((row) => (
                <li key={row.id} className={c('contact-row contact-row--demo')}>
                  <div className={c('contact-avatar')}>{row.name[0]?.toUpperCase()}</div>
                  <div className={c('contact-info')}>
                    <span className={c('contact-name-row')}>
                      <span className={c('contact-name')}>{row.name}</span>
                      <span className={c('demo-badge')}>{t('onboarding.demo.label')}</span>
                    </span>
                    <span className={c('contact-subtitle')}>{row.phone}</span>
                  </div>
                </li>
              ))}
            </ul>
            <p className={c('demo-note')}>{t('onboarding.demo.contactsNote')}</p>
          </>
        ) : contacts.length === 0 ? (
          <div className={c('empty-state')}>
            <BaseIcon name="group" className={c('empty-icon')} size="xl" />
            <p className={c('empty-text')}>{t('contacts.list.emptyTitle')}</p>
            <p className={c('empty-sub')}>{t('contacts.list.emptySubtitle')}</p>
          </div>
        ) : (
          <ul className={c('contacts-list')}>
            {contacts.map((contact) => {
              const name = resolveContactName(contact);
              const primary = getPrimaryPhone(contact);
              const blocked = blockedContactIds.has(contact.id);
              return (
                <li
                  key={contact.id}
                  className={c('contact-row')}
                  role="button"
                  tabIndex={0}
                  onClick={() => openDetail(contact)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    openDetail(contact);
                  }}
                >
                  {(() => {
                    const look = blocked ? {} : avatarOf(friendOfContact.get(contact.id));
                    return look.uri || look.emoji ? (
                      <AvatarBadge letters={initialsOf(name)} size={40} {...look} />
                    ) : (
                      <div className={c('contact-avatar')}>{name[0]?.toUpperCase()}</div>
                    );
                  })()}
                  <div className={c('contact-info')}>
                    <span className={c('contact-name-row')}>
                      <span className={c('contact-name')}>{name}</span>
                      {friendContactIds.has(contact.id) && !blocked && (
                        <BaseTooltip text={t('friendships.tooltip')}>
                          <BaseIcon name="group" className={c('friend-icon')} />
                        </BaseTooltip>
                      )}
                      {blocked && (
                        <BaseTooltip text={t('blocks.tooltip')}>
                          <BaseIcon name="block" className={c('blocked-icon')} />
                        </BaseTooltip>
                      )}
                    </span>
                    {primary && (
                      <span className={c('contact-subtitle')}>{formatPhoneDisplay(primary)}</span>
                    )}
                  </div>
                  <BaseIcon name="chevron_right" className={c('row-arrow')} />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );

  const detailView = liveContact && (
    <div key="detail">
      <ContactDetailView
        ref={detailRef}
        mode={s.detailEditMode}
        contact={liveContact}
        linkedFriendUserId={detailLinkedFriendUserId}
        embedded={detailEditPage && !isDesktop}
        onModeChange={(mode) => (s.detailEditMode = mode)}
        onSavingChange={(saving) => (s.detailSaving = saving)}
        onEditContact={(contact) => {
          openDetail(contact);
          s.detailEditMode = 'edit';
        }}
        onShowTours={onShowFriendTours}
      />
      {detailViewMatchedUserId && !isDismissed(liveContact.id) && !s.deleting && (
        <ConnectPrompt
          matchedUserId={detailViewMatchedUserId}
          beforeSend={commitDetailEdits}
          beforeDismiss={s.detailEditMode === 'edit' ? commitDetailEdits : undefined}
          showDismiss={s.detailEditMode === 'edit'}
          className={c('detail-connect-prompt')}
          onDismissed={() => dismiss(liveContact.id)}
        />
      )}
    </div>
  );

  const importResultsView = (
    <div className={c('results-view')}>
      <ul className={c('results-summary-box')}>
        {importSummary.imported > 0 && (
          <li>{t('contacts.addDialog.summaryImported', { count: importSummary.imported })}</li>
        )}
        {importSummary.phoneDuplicate > 0 && (
          <li>
            {t('contacts.addDialog.summaryPhoneDuplicate', {
              count: importSummary.phoneDuplicate,
            })}
          </li>
        )}
        {importSummary.nameDuplicate > 0 && (
          <li>
            {t('contacts.addDialog.summaryNameDuplicate', { count: importSummary.nameDuplicate })}
          </li>
        )}
        {importSummary.unparseable > 0 && (
          <li>
            {t('contacts.addDialog.summaryUnparseable', { count: importSummary.unparseable })}
          </li>
        )}
      </ul>
      <ul className={c('results-list')}>
        {s.importResults.map((result, i) => (
          <li key={i} className={c('result-item')}>
            <div className={c('result-info')}>
              <span className={c('result-name')}>
                {result.firstName}
                {result.lastName ? ` ${result.lastName}` : ''}
              </span>
              {result.primaryPhone && (
                <span className={c('result-phone')}>
                  <BaseIcon name="star" className={c('star-icon-sm')} />
                  {formatPhoneDisplay(result.primaryPhone)}
                  {result.extraPhoneCount > 0 && (
                    <span className={c('extra-phones')}>
                      {t('contacts.addDialog.extraPhones', { count: result.extraPhoneCount })}
                    </span>
                  )}
                </span>
              )}
              {showsRawPhones(result) && (
                <BaseTooltip
                  text={t('contacts.addDialog.unparseableTooltip', {
                    values: result.rawPhoneNumbers.join(', '),
                  })}
                >
                  <span
                    className={c(
                      'result-phone',
                      result.status === 'imported'
                        ? 'result-phone-discarded'
                        : 'result-phone-warning',
                    )}
                  >
                    ⚠ {rawPhoneSummary(result)}
                  </span>
                </BaseTooltip>
              )}
              {s.importRowMatches[i]?.map((uid) => (
                <ConnectPrompt
                  key={uid}
                  matchedUserId={uid}
                  onDismissed={() =>
                    (s.importRowMatches = s.importRowMatches.map((row, j) =>
                      j === i ? row.filter((u) => u !== uid) : row,
                    ))
                  }
                />
              ))}
            </div>
            <span
              className={c(
                'result-badge',
                result.status === 'imported' ? 'badge-imported' : 'badge-skipped',
              )}
            >
              {result.status === 'imported'
                ? t('contacts.list.importedLabel')
                : result.skipReason === 'phoneDuplicate'
                  ? t('contacts.addDialog.summaryPhoneDuplicateBadge')
                  : t('contacts.list.skippedLabel')}
            </span>
          </li>
        ))}
      </ul>
      <div className={c('results-actions')}>
        <BaseButton variant="text" size="sm" onClick={switchAddToForm}>
          <BaseIcon name="add" size="sm" />
          {t('contacts.list.addManuallyBtn')}
        </BaseButton>
        <BaseButton type="button" variant="primary" onClick={backToList}>
          {t('contacts.addDialog.doneBtn')}
        </BaseButton>
      </div>
    </div>
  );

  const addForm = (
    <div className={c('form-wrapper')}>
      <div className={c('import-actions')}>
        <BaseButton
          variant="secondary"
          size="sm"
          data-testid="import-file-btn"
          disabled={s.isAddLoading}
          onClick={() => fileInput.current?.click()}
        >
          <BaseIcon name="upload_file" size="sm" />
          {t('contacts.addDialog.importFileBtn')}
        </BaseButton>
        {isContactPickerSupported && (
          <BaseButton
            variant="secondary"
            size="sm"
            data-testid="import-picker-btn"
            disabled={s.isAddLoading}
            onClick={() => void handleContactPickerImport()}
          >
            <BaseIcon name="contacts" size="sm" />
            {t('contacts.addDialog.importContactsBtn')}
          </BaseButton>
        )}
        {/* No `multiple`: one file only. */}
        <input
          ref={fileInput}
          type="file"
          accept=".vcf,.vcard,text/vcard,text/x-vcard"
          className={c('file-input-hidden')}
          onChange={(e) => void handleFileChange(e)}
        />
      </div>
      <p className={c('format-hint')}>{t('contacts.addDialog.help.formatHint')}</p>
      <ContactImportHelp />
      <div className={c('divider')} />

      {s.duplicateConflict ? (
        <div className={c('duplicate-disclaimer')}>
          <p className={c('duplicate-title')}>
            <BaseIcon name="warning" className={c('warn-icon')} />
            {t('contacts.shared.duplicateTitle')}
          </p>
          <p className={c('duplicate-text')}>
            {s.duplicateConflict === 'generic'
              ? t('contacts.shared.duplicateGenericText')
              : t('contacts.shared.duplicateText', {
                  name: resolveContactName(s.duplicateConflict),
                })}
          </p>
          <div className={c('duplicate-actions')}>
            <BaseButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                s.duplicateConflict = null;
                backToList();
              }}
            >
              {t('contacts.shared.discardBtn')}
            </BaseButton>
            {s.duplicateConflict !== 'generic' && (
              <BaseButton
                type="button"
                variant="primary"
                size="sm"
                onClick={editConflictingContact}
              >
                {t('contacts.shared.editExistingBtn')}
              </BaseButton>
            )}
          </div>
        </div>
      ) : (
        <>
          {s.addError && <p className={c('error-text')}>{s.addError}</p>}
          <ContactForm
            ref={addFormRef}
            formId="contact-add-form"
            embedded={addFormPage && !isDesktop}
            submitLabel={t('contacts.addDialog.title')}
            isLoading={s.isAddLoading}
            onSubmit={(data) => void handleAddSubmit(data)}
            onCancel={backToList}
            onPhoneChange={onFormPhoneInput}
          />
          {s.manualPromptUserId && !s.manualPromptDismissed && (
            <ConnectPrompt
              matchedUserId={s.manualPromptUserId}
              beforeSend={prepareAddFormForConnect}
              beforeDismiss={commitAddFormForConnect}
              onSent={() => handleAddConnectDone(true)}
              onDismissed={() => handleAddConnectDone(false)}
            />
          )}
        </>
      )}
    </div>
  );

  return (
    <AdaptiveOverlay
      title={sheetTitle}
      page={contactPage}
      showBack={contactPage || view === 'detail'}
      onClose={handleClose}
      onBack={handlePageBack}
      pageAction={
        !contactPage ? undefined : addFormPage ? (
          <BaseButton
            type="submit"
            form="contact-add-form"
            variant="primary"
            size="sm"
            disabled={s.isAddLoading}
          >
            {t('contacts.addDialog.title')}
          </BaseButton>
        ) : (
          <BaseButton
            type="button"
            variant="primary"
            size="sm"
            disabled={s.detailSaving}
            onClick={() => void detailRef.current?.saveAll()}
          >
            {s.detailSaving ? t('contacts.detailView.savingBtn') : t('contacts.detailView.saveBtn')}
          </BaseButton>
        )
      }
      footer={
        view === 'detail' && liveContact && s.detailEditMode === 'view' ? (
          <ContactDetailActions
            contact={liveContact}
            linkedFriendUserId={detailLinkedFriendUserId}
            onEdit={() => detailRef.current?.enterEditMode()}
            onDeleting={(deleting) => (s.deleting = deleting)}
            onDeleted={backToList}
          />
        ) : undefined
      }
    >
      {/* Views push/pop: forward slides in from the right, back from the left. */}
      <Transition swap name={view === 'list' ? 'view-pop' : 'view-push'}>
        {view === 'list' ? (
          listView
        ) : view === 'detail' && liveContact ? (
          detailView
        ) : view === 'add' ? (
          <div key="add" className={c('add-view')}>
            {s.addViewState === 'import-results' ? importResultsView : addForm}
          </div>
        ) : null}
      </Transition>
      <ErrorSnackbar
        info
        message={snackbar.snackbar.message}
        visible={snackbar.snackbar.visible}
        onDismiss={snackbar.dismiss}
      />
    </AdaptiveOverlay>
  );
}
