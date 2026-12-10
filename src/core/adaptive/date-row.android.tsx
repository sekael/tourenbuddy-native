import { DatePickerDialog, Host, TimePickerDialog } from '@expo/ui/jetpack-compose';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { useFormatter } from '@/core/i18n/format';
import { color, size, space } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { DateRowProps } from './list';
import { Text } from './text';

/** As iOS reads a date or a time in its rows. */
const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
};
const TIME_FORMAT: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };

/**
 * Android: the row reads the value as the iOS one does; a tap opens Material 3's date picker dialog
 * (a time: its time picker), on the value or, unset, on today or the earliest allowed day. The
 * date picker works in UTC days: the local day goes in and comes out as one.
 */
export function DateRow({
  title,
  value,
  onChange,
  mode = 'date',
  minimumDate,
  placeholder,
  onClear,
  clearLabel,
}: DateRowProps) {
  const { t } = useTranslation();
  const { formatDate } = useFormatter();
  const [open, setOpen] = useState(false);
  const text = value ? formatDate(value, mode === 'date' ? DATE_FORMAT : TIME_FORMAT) : null;
  const shown = value ?? minimumDate ?? new Date();

  const pick = (picked: Date) => {
    setOpen(false);
    const next = new Date(shown);
    if (mode === 'date') {
      next.setFullYear(picked.getUTCFullYear(), picked.getUTCMonth(), picked.getUTCDate());
    } else {
      next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    }
    onChange(next);
  };
  const dialogProps = {
    confirmButtonLabel: t('common.done'),
    dismissButtonLabel: t('common.cancel'),
    color: color.primary,
    onDateSelected: pick,
    onDismissRequest: () => setOpen(false),
  };
  const utcDay = (d: Date) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));

  return (
    <View style={styles.row}>
      <Pressable
        role="button"
        aria-label={text ? `${title}, ${text}` : title}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
      >
        <Text variant="caption" style={styles.muted}>
          {title}
        </Text>
        <Text style={text ? undefined : styles.muted}>{text ?? placeholder ?? ''}</Text>
      </Pressable>
      {value && onClear ? (
        <Pressable role="button" aria-label={clearLabel} onPress={onClear} style={styles.clear}>
          <Icon name="close" color={color.onSurfaceVariant} size={20} />
        </Pressable>
      ) : null}
      {open ? (
        <Host matchContents>
          {mode === 'date' ? (
            <DatePickerDialog
              {...dialogProps}
              initialDate={utcDay(shown).toISOString()}
              selectableDates={minimumDate ? { start: minimumDate } : undefined}
            />
          ) : (
            <TimePickerDialog {...dialogProps} initialDate={shown.toISOString()} is24Hour />
          )}
        </Host>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  main: { flex: 1, paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xxs },
  muted: { color: color.onSurfaceVariant },
  pressed: { backgroundColor: color.neutralContainer },
  clear: {
    width: size.touch,
    height: size.touch,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
