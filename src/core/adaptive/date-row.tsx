import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { color, fieldType, size, space } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { DateRowProps } from './list';
import { Text } from './text';

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isoTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * The web: a plain field in ISO form (`YYYY-MM-DD`, `HH:MM`), which the web turns into
 * the browser's own date and time inputs (`*.web.tsx` can refine). Android opens Material's date
 * and time dialogs (`date-row.android.tsx`).
 */
export function DateRow({
  title,
  value,
  onChange,
  mode = 'date',
  placeholder,
  onClear,
  clearLabel,
}: DateRowProps) {
  const format = mode === 'date' ? isoDate : isoTime;
  const [draft, setDraft] = useState(value ? format(value) : '');
  const commit = (text: string) => {
    setDraft(text);
    const match =
      mode === 'date' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(text) : /^(\d{1,2}):(\d{2})$/.exec(text);
    if (!match) return;
    const next = value ? new Date(value) : new Date();
    if (mode === 'date') next.setFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    else next.setHours(Number(match[1]), Number(match[2]), 0, 0);
    if (!Number.isNaN(next.getTime())) onChange(next);
  };
  return (
    <View style={styles.fieldRow}>
      <Text variant="caption" style={styles.muted}>
        {title}
      </Text>
      <View style={styles.dateLine}>
        <TextInput
          aria-label={title}
          value={draft}
          placeholder={placeholder ?? (mode === 'date' ? 'YYYY-MM-DD' : 'HH:MM')}
          placeholderTextColor={color.onSurfaceVariant}
          onChangeText={commit}
          inputMode="numeric"
          style={[styles.input, styles.dateInput]}
        />
        {value && onClear ? (
          <Pressable
            role="button"
            aria-label={clearLabel}
            onPress={() => {
              setDraft('');
              onClear();
            }}
          >
            <Icon name="close" color={color.onSurfaceVariant} size={20} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fieldRow: { paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xxs },
  muted: { color: color.onSurfaceVariant },
  input: {
    ...fieldType.body,
    color: color.onSurface,
    minHeight: size.touch - space.xs,
    paddingVertical: space.xs,
  },
  dateLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dateInput: { flex: 1 },
});
