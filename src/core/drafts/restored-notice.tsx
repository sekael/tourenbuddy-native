import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { ListRow, ListSection } from '@/core/adaptive/list';

/**
 * At the top of a form opened again after a restart (#40): what happened, and the way to drop the
 * values brought back (it closes the form as it was saved last), asked first as the form's Cancel
 * asks.
 */
export function RestoredNotice({ onDiscard }: { onDiscard: () => void }) {
  const { t } = useTranslation();
  const confirm = () =>
    Alert.alert(t('tours.form.discardTitle'), undefined, [
      { text: t('tours.creation.keepEditing'), style: 'cancel' },
      { text: t('contacts.shared.discardBtn'), style: 'destructive', onPress: onDiscard },
    ]);
  return (
    <ListSection>
      <ListRow
        title={t('drafts.restored')}
        subtitle={t('drafts.restoredBody')}
        icon="history"
        chevron={false}
      />
      <ListRow title={t('drafts.discard')} icon="delete" destructive onPress={confirm} />
    </ListSection>
  );
}
