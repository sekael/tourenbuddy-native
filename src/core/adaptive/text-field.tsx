import { use, useState, type ComponentRef, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { color, fieldType, radius, size, space } from '@/core/theme/tokens';

import { FieldFocus } from './form-scroll';
import { Icon } from './icon';

export type TextFieldProps = Omit<TextInputProps, 'aria-label' | 'accessibilityLabel'> & {
  /** The field's accessible name; the placeholder is not one. */
  label: string;
  /** To move the focus here, as the return key of the field before does. */
  ref?: Ref<TextFieldHandle>;
  /**
   * A × that empties the field while it is edited (iOS's own clear button; drawn on Android and
   * web), for a value carried over from elsewhere, so it is replaced rather than typed onto.
   */
  clearable?: boolean;
};

export type TextFieldHandle = ComponentRef<typeof TextInput>;

/**
 * The system text field (`UITextField` on iOS, `EditText` on Android) on an opaque fill, so its
 * contrast never depends on what is behind it. Pass content types for autofill. In a
 * `FormScrollView`, focusing it brings it into view above the keyboard.
 */
export function TextField({ label, style, onFocus, onBlur, clearable, ...props }: TextFieldProps) {
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);
  const reveal = use(FieldFocus);
  const drawnClear = clearable && Platform.OS !== 'ios';

  const input = (
    <TextInput
      aria-label={label}
      placeholderTextColor={color.onSurfaceVariant}
      selectionColor={color.primary}
      {...props}
      // A field never stands empty and unnamed: without a placeholder its name stands in.
      placeholder={props.placeholder ?? label}
      onFocus={(event) => {
        setFocused(true);
        reveal?.();
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      clearButtonMode={clearable ? 'while-editing' : undefined}
      style={[styles.field, focused && styles.focused, drawnClear && styles.roomForClear, style]}
    />
  );
  if (!drawnClear) return input;
  return (
    <View>
      {input}
      {focused && !!props.value && props.editable !== false ? (
        <Pressable
          role="button"
          aria-label={t('core.field.clear')}
          onPress={() => props.onChangeText?.('')}
          hitSlop={space.xs}
          style={styles.clear}
        >
          <Icon name="close" size={20} color={color.onSurfaceVariant} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    ...fieldType.body,
    color: color.onSurface,
    backgroundColor: color.surface,
    borderWidth: size.fieldBorder,
    borderColor: color.outlineVariant,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: size.touch,
  },
  focused: { borderColor: color.primary, backgroundColor: color.background },
  roomForClear: { paddingRight: size.touch },
  // The × at the field's end, a thumb's width, centred on its height.
  clear: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: size.touch,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
