import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, Linking } from 'react-native';

import { ListRow, ListSection } from '@/core/adaptive/list';
import { Page, Screen } from '@/core/adaptive/screen';
import {
  BUG_REPORT_GITHUB_ISSUE_URL,
  FEEDBACK_EMAIL,
  FEEDBACK_GITHUB_ISSUE_URL,
} from '@/core/feedback';

/**
 * Feedback (feedback): an email first, which needs no account (#91), then an idea or a bug on
 * GitHub, saying it needs a GitHub account.
 */
export function FeedbackSheet() {
  const { t } = useTranslation();
  const open = (url: string) => () =>
    void Linking.openURL(url).catch(() =>
      Alert.alert(t('core.feedback.sheet.errorOpening', { email: FEEDBACK_EMAIL })),
    );

  return (
    // As tall as its two sections: at the map sheets' half height the last footer was cut off.
    <Screen fit>
      <Page title={t('core.feedback.sheet.title')} onClose={() => router.back()}>
        <ListSection
          title={t('core.feedback.sheet.emailSection')}
          footer={t('core.feedback.sheet.emailFooter')}
        >
          <ListRow
            title={t('core.feedback.sheet.emailBtn')}
            subtitle={FEEDBACK_EMAIL}
            icon="mail"
            onPress={() =>
              void Linking.openURL(`mailto:${FEEDBACK_EMAIL}`).catch(() =>
                Alert.alert(t('core.feedback.sheet.errorMail', { email: FEEDBACK_EMAIL })),
              )
            }
          />
        </ListSection>
        <ListSection
          title={t('core.feedback.sheet.githubSection')}
          footer={`${t('core.feedback.sheet.githubFooter')} ${t('core.feedback.sheet.securityHint', { email: FEEDBACK_EMAIL })}`}
        >
          <ListRow
            title={t('core.feedback.sheet.openIssue')}
            icon="feedback"
            onPress={open(FEEDBACK_GITHUB_ISSUE_URL)}
          />
          <ListRow
            title={t('core.feedback.sheet.openBugReport')}
            icon="flag"
            onPress={open(BUG_REPORT_GITHUB_ISSUE_URL)}
          />
        </ListSection>
      </Page>
    </Screen>
  );
}
