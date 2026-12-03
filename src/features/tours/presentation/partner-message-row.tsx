import * as SMS from 'expo-sms';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { ListRow } from '@/core/adaptive/list';
import { createLogger } from '@/core/logging/logger';
import { type Contact, resolveContactName } from '@/features/contacts/domain/entities/contact';
import { messagePhone } from '@/features/contacts/domain/utils/contact-actions';

const log = createLogger('PartnerMessage');

/**
 * "Message everyone" on the owner's tour (tour-partner-message): the system's message composer,
 * addressed to every partner with a phone number, the tour's name and date filled in. No app can
 * make or name a group in WhatsApp or Messages, so the text says which tour it is about. Partners
 * without a number are named; with fewer than two partners there is no group to write to.
 */
export function PartnerMessageRow({ partners, text }: { partners: Contact[]; text: string }) {
  const { t } = useTranslation();
  // A ref, not state: a second tap in the same frame must already see the first.
  const opening = useRef(false);
  if (partners.length < 2) return null;

  const phones = partners.map(messagePhone);
  const recipients = phones.filter((phone): phone is string => phone !== null);
  const missing = partners.filter((_, i) => phones[i] === null).map(resolveContactName);

  const unavailable = () =>
    Alert.alert(
      t('tours.infoSheet.messageUnavailableTitle'),
      t('tours.infoSheet.messageUnavailable'),
    );

  async function compose() {
    if (opening.current) return;
    opening.current = true;
    try {
      // No SMS or iMessage on this device, or the Simulator.
      if (!(await SMS.isAvailableAsync())) return unavailable();
      // Settles when the composer closes; whether it was sent doesn't matter here.
      await SMS.sendSMSAsync(recipients, text);
    } catch (error) {
      log.warn('Opening the message composer failed', error);
      unavailable();
    } finally {
      opening.current = false;
    }
  }

  return (
    <ListRow
      title={t('tours.infoSheet.messageAllBtn')}
      subtitle={
        recipients.length === 0
          ? t('tours.infoSheet.messageNoPhones')
          : missing.length > 0
            ? t('tours.infoSheet.messageMissing', { names: missing.join(', ') })
            : undefined
      }
      icon="chat"
      chevron={false}
      disabled={recipients.length === 0}
      onPress={() => void compose()}
    />
  );
}
