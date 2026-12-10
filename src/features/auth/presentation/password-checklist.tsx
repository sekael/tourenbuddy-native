import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/core/adaptive/icon';
import { Text } from '@/core/adaptive/text';
import { color, space } from '@/core/theme/tokens';

import { PASSWORD_MIN_LENGTH, passwordChecks, type PasswordCheck } from '../domain/credentials';

const CHECKS: PasswordCheck[] = ['length', 'letters', 'digit', 'symbol'];

/**
 * A new password's rules, each ticked as soon as it holds (#79): what is still missing shows while
 * typing, not as an error after the tap. Over the sign-in photo (`overPhoto`) in its light colours.
 */
export function PasswordChecklist({
  password,
  overPhoto = false,
}: {
  password: string;
  overPhoto?: boolean;
}) {
  const { t } = useTranslation();
  const checks = passwordChecks(password);
  const text = overPhoto ? color.onContrastVariant : color.onSurfaceVariant;
  const met = overPhoto ? color.successOnContrast : color.success;

  return (
    <View style={styles.list}>
      {CHECKS.map((check) => {
        const label = t(`auth.password.checks.${check}`, { min: PASSWORD_MIN_LENGTH });
        const done = checks[check];
        return (
          <View
            key={check}
            style={styles.row}
            accessible
            aria-label={`${label}: ${done ? t('auth.password.checkMet') : t('auth.password.checkOpen')}`}
          >
            <Icon
              name={done ? 'check_circle' : 'radio_button_unchecked'}
              size={18}
              color={done ? met : text}
            />
            <Text variant="caption" style={[styles.label, { color: text }]}>
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  label: { flexShrink: 1 },
});
