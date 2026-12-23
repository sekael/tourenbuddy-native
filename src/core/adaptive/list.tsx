import {
  Children,
  isValidElement,
  use,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  Alert,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  useWindowDimensions,
  View,
  type KeyboardTypeOptions,
  type TextInputProps,
} from 'react-native';
import Svg, { Circle as SvgCircle } from 'react-native-svg';

import { color, fieldType, radius, size, space, type as typeScale } from '@/core/theme/tokens';

import { Avatar, type AvatarProps } from './avatar';
import { FieldFocus, FormScrollView } from './form-scroll';
import { Icon } from './icon';
import type { IconName } from './icons';
import { Segments } from './segments';
import { TrackSlider, type TrackSliderProps } from './slider';
import { Text } from './text';

/**
 * Grouped lists and forms (adaptive-lists-forms, D5). The Material implementation, shared by
 * Android and the web; iOS (`list.ios.tsx`) builds the same props from SwiftUI's `List` and
 * `Form`. Feature screens compose these and never branch on the platform.
 */

/**
 * Android's "large" text and beyond as React Native's font scale: a row's value goes under its
 * title and its text wraps, as iOS does from its accessibility sizes, so a title never breaks
 * mid-word beside it.
 */
const STACKED_SCALE = 1.3;

export type RowAction = {
  label: string;
  icon?: IconName;
  destructive?: boolean;
  onPress: () => void;
};

export type GroupedListProps = {
  children: ReactNode;
  /** A form: iOS uses SwiftUI `Form` (fields), otherwise `List` (rows). */
  form?: boolean;
  /** Pull to refresh. */
  onRefresh?: () => Promise<void>;
  /** Content above the first section that is not a row (a hero), drawn by the app. */
  header?: ReactNode;
  /** Material: whether the list is scrolled from its top (the bar above takes a tint). */
  onScrolled?: (scrolled: boolean) => void;
  /** Material: where the list starts (a page coming back), and where it comes to rest. */
  offset?: { initial: number; onRest: (y: number) => void };
  testID?: string;
};

export type ListSectionProps = { title?: string; footer?: string; children: ReactNode };

export type ListRowProps = {
  title: string;
  subtitle?: string;
  /** Small print under the subtitle: where the row's value comes from. */
  note?: string;
  /** Trailing secondary text (a setting's current value). */
  value?: string;
  /** A bar under the text, 0 to 1 (a download under way). */
  progress?: number;
  icon?: IconName;
  /** The icon's tint; the brand colour by default. */
  iconColor?: string;
  /** A status colour (a recommendation's good, mixed, poor): a dot at the row's leading edge. */
  accent?: string;
  /** Who someone is in place of the icon (as Settings): their picture, emoji or initials. */
  avatar?: AvatarProps;
  onPress?: () => void;
  /** Disclosure chevron; on by default for a row that navigates (`onPress`, not destructive). */
  chevron?: boolean;
  destructive?: boolean;
  /** A count or a short label at the trailing edge (the inbox's unread count). */
  badge?: string | number;
  /**
   * A score out of 100 at the trailing edge, as a ring in its colour filled to the score with the
   * number inside (a recommendation's, owner 2026-12-19, O-22); `label` is what it reads aloud.
   */
  score?: { value: number; color: string; label: string };
  /** A checkmark at the trailing edge (single choice lists). */
  checked?: boolean;
  disabled?: boolean;
  swipeActions?: RowAction[];
  leadingSwipeActions?: RowAction[];
  contextActions?: RowAction[];
  /** A tap opens these as a menu (iOS: the system menu from the row). */
  menu?: RowAction[];
  /** A button of its own at the trailing edge, its icon alone (a download's stop). */
  accessory?: RowAction;
  accessibilityLabel?: string;
  testID?: string;
};

export type ToggleRowProps = {
  title: string;
  subtitle?: string;
  icon?: IconName;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
};

export type TextRowProps = {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'phone-pad' | 'decimal-pad' | 'url';
  autoCapitalize?: 'none' | 'words' | 'sentences' | 'characters';
  textContentType?:
    | 'name'
    | 'givenName'
    | 'familyName'
    | 'nickname'
    | 'emailAddress'
    | 'telephoneNumber'
    | 'oneTimeCode'
    | 'URL';
  maxLength?: number;
  /** Shown under the field in the error colour. */
  error?: string;
  onSubmit?: () => void;
  /** Focused as it appears (a row just added): the system scrolls it above the keyboard. */
  autoFocus?: boolean;
};

export type PickerOption<T extends string | number> = {
  value: T;
  label: string;
  /** Shown greyed, not to be picked (say why in the section's footer). */
  disabled?: boolean;
};

export type PickerRowProps<T extends string | number> = {
  title: string;
  value: T;
  options: PickerOption<T>[];
  onChange: (value: T) => void;
  icon?: IconName;
  /** The icon's colour (an activity's); the brand colour by default. */
  iconColor?: string;
  /**
   * `menu` (default) pops a menu from the row; `segmented` shows the options inline, under the
   * row's icon and title when it has an icon (a section's only choice needs neither).
   */
  style?: 'menu' | 'segmented';
};

export type DateRowProps = {
  title: string;
  value: Date | null;
  onChange: (value: Date) => void;
  mode?: 'date' | 'time';
  minimumDate?: Date;
  /** An unset value shows this and a tap sets today. */
  placeholder?: string;
  onClear?: () => void;
  clearLabel?: string;
};

export type StepperRowProps = {
  title: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  format?: (value: number) => string;
};

/**
 * A value picked along a range (the pace, a recommendation limit): a slider, the value beside the
 * title.
 */
export type SliderRowProps = Omit<StepperRowProps, 'onChange'> & {
  /** Called once, when the slider is let go; a returned promise is the save (iOS: held till done). */
  onChange: (value: number) => Promise<unknown> | void;
  icon?: IconName;
  /** The slow and the fast end's icons (a tortoise and a hare); without, a bare slider. */
  minIcon?: IconName;
  maxIcon?: IconName;
  /** The slider's colour (a limit's status); the brand colour by default. */
  tint?: string;
  /** Typing the value instead: iOS asks in a prompt from the value, Android and the web in place. */
  entry?: SliderEntry;
};

export type SliderEntry = {
  /** The prompt's title when the row's own needs its section to make sense ("Wind: gusts"). */
  title?: string;
  /** The value as it is typed ("40"; "" when unset). */
  text: string;
  /** What to type, under the prompt's title ("Mixed from, now 40 km/h. Between 5 and 150."). */
  hint?: string;
  /** Unset, by name ("never"): iOS offers it as the prompt's own button, Material as the empty field. */
  never?: string;
  /** Negative numbers too (the keyboard then has a minus). */
  signed?: boolean;
  /** A decimal point too (the pace: 1.2). */
  decimal?: boolean;
  /** What was typed; "" is unset. `false`: refused, `rejected` then says why. */
  onSubmit: (text: string) => boolean | void;
  /**
   * Said when a typed value is refused, or nothing was typed into iOS's prompt ("Not saved: enter 5
   * to 150 km/h, or 0 for never."): a refusal never passes without a word (#88 follow-up).
   */
  rejected?: string;
};

export type ContentRowProps = { children: ReactNode; accessibilityLabel?: string };

export type EmptyStateProps = {
  icon: IconName;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
};

/**
 * Android draws edge to edge: the keyboard covers a list's end instead of shortening it, and rows
 * that fit the list never scrolled out from under it (the map search's last results, round 14,
 * F-G18-search-keyboard-no-scroll). Room for the keyboard under the rows lets them scroll above it.
 * A form ends at the keyboard instead (`FormScrollView`).
 */
function useKeyboardRoom(on: boolean) {
  const android = on && Platform.OS === 'android';
  const [height, setHeight] = useState(() =>
    android && Keyboard.isVisible() ? (Keyboard.metrics()?.height ?? 0) : 0,
  );
  useEffect(() => {
    if (!android) return;
    const shown = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) =>
      setHeight(endCoordinates.height),
    );
    const hidden = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [android]);
  return android ? height : 0;
}

export function GroupedList({
  children,
  form,
  onRefresh,
  header,
  onScrolled,
  offset,
  testID,
}: GroupedListProps) {
  const [refreshing, setRefreshing] = useState(false);
  const scrolled = useRef(false);
  const rest = (event: NativeSyntheticEvent<NativeScrollEvent>) =>
    offset?.onRest(event.nativeEvent.contentOffset.y);
  // A form ends at the keyboard (Android draws edge to edge: the keyboard no longer shortens the
  // window) and brings the focused field above it, a row just added too (O-1).
  const Scroll = form ? FormScrollView : ScrollView;
  const keyboard = useKeyboardRoom(!form);
  return (
    <Scroll
      testID={testID}
      contentOffset={offset ? { x: 0, y: offset.initial } : undefined}
      onScrollEndDrag={rest}
      onMomentumScrollEnd={rest}
      style={styles.list}
      contentContainerStyle={[
        styles.listContent,
        keyboard ? { paddingBottom: space.xxxl + keyboard } : null,
      ]}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      // Android: the bottom sheet hands a drag to its scrolling child only when that child takes
      // part in nested scrolling. Without it the sheet took every drag down, so a list scrolled
      // down in a sheet never came back up: the sheet shrank instead (the route step, O-1).
      nestedScrollEnabled
      scrollEventThrottle={16}
      onScroll={(event) => {
        const now = event.nativeEvent.contentOffset.y > 0;
        if (now === scrolled.current) return;
        scrolled.current = now;
        onScrolled?.(now);
      }}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            colors={[color.primary]}
            onRefresh={() => {
              setRefreshing(true);
              void onRefresh().finally(() => setRefreshing(false));
            }}
          />
        ) : undefined
      }
    >
      {header}
      {children}
    </Scroll>
  );
}

export function ListSection({ title, footer, children }: ListSectionProps) {
  const rows = Children.toArray(children).filter(isValidElement);
  if (rows.length === 0) return null;
  return (
    <View style={styles.section}>
      {title ? (
        <Text variant="caption" role="heading" level={3} style={styles.sectionTitle}>
          {title}
        </Text>
      ) : null}
      <View style={styles.card}>
        {rows.map((row, index) => (
          <View key={row.key ?? index} style={index > 0 ? styles.divided : undefined}>
            {row}
          </View>
        ))}
      </View>
      {footer ? (
        <Text variant="caption" style={styles.footer}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

export function ListRow({
  title,
  subtitle,
  note,
  value,
  progress,
  icon,
  iconColor,
  avatar,
  onPress,
  chevron,
  destructive,
  badge,
  score,
  checked,
  disabled,
  swipeActions,
  leadingSwipeActions,
  contextActions,
  accent,
  menu: tapMenu,
  accessory,
  accessibilityLabel,
  testID,
}: ListRowProps) {
  const [menu, setMenu] = useState(false);
  const stacked = useWindowDimensions().fontScale >= STACKED_SCALE;
  // Two lines keep a list even; a recommendation (at most five rows) shows its name in full.
  const lines = stacked || score ? undefined : 2;
  // Material has no swipe or context menu: a long press (or, for a menu row, a tap) lists them.
  const extra = tapMenu?.length
    ? tapMenu
    : [...(leadingSwipeActions ?? []), ...(swipeActions ?? []), ...(contextActions ?? [])];
  const showChevron = chevron ?? (!!onPress && !destructive && !tapMenu);
  const press = tapMenu?.length ? () => setMenu((open) => !open) : onPress;
  const content = (
    <View style={styles.row}>
      {accent ? <View style={[styles.accent, { backgroundColor: accent }]} /> : null}
      {avatar ? (
        // In place of an icon (a friend among contacts), the avatar keeps the icon's column, so
        // titles line up; alone (who the user is), it takes its own width.
        <View style={icon ? styles.iconColumn : undefined}>
          <Avatar {...avatar} />
        </View>
      ) : icon ? (
        <Icon name={icon} color={iconColor ?? (destructive ? color.error : color.primary)} />
      ) : null}
      <View style={styles.rowText}>
        <Text style={[styles.title, destructive && styles.destructive]} numberOfLines={lines}>
          {title}
        </Text>
        {subtitle ? (
          // Whole, as iOS wraps it: a hint cut off mid-sentence says nothing.
          <Text variant="caption" style={styles.muted}>
            {subtitle}
          </Text>
        ) : null}
        {note ? (
          <Text variant="note" style={styles.muted}>
            {note}
          </Text>
        ) : null}
        {value && stacked ? (
          <Text variant="caption" style={styles.muted}>
            {value}
          </Text>
        ) : null}
        {progress !== undefined ? (
          <View style={styles.track} role="progressbar" aria-valuenow={Math.round(progress * 100)}>
            <View
              style={[styles.fill, { width: `${Math.min(Math.max(progress, 0), 1) * 100}%` }]}
            />
          </View>
        ) : null}
      </View>
      {value && !stacked ? (
        <Text variant="caption" style={styles.muted} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {badge !== undefined && badge !== '' && badge !== 0 ? (
        <View style={styles.badge}>
          <Text variant="caption" style={styles.badgeText}>
            {String(badge)}
          </Text>
        </View>
      ) : null}
      {score ? <ScoreRing {...score} /> : null}
      {checked ? <Icon name="check" color={color.primary} size={20} /> : null}
      {showChevron ? <Icon name="chevron_right" color={color.onSurfaceVariant} size={20} /> : null}
      {accessory?.icon ? (
        <Pressable
          role="button"
          aria-label={accessory.label}
          onPress={accessory.onPress}
          hitSlop={space.xs}
          style={styles.accessory}
        >
          <Icon name={accessory.icon} color={color.primary} size={26} />
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View>
      <Pressable
        testID={testID}
        role={press ? 'button' : undefined}
        aria-label={accessibilityLabel ?? title}
        aria-disabled={disabled}
        aria-expanded={tapMenu?.length ? menu : undefined}
        disabled={disabled || (!press && extra.length === 0)}
        onPress={press}
        onLongPress={extra.length > 0 ? () => setMenu((open) => !open) : undefined}
        style={({ pressed }) => [pressed && styles.pressed, disabled && styles.disabled]}
      >
        {content}
      </Pressable>
      {menu ? (
        <View style={styles.actions}>
          {extra.map((action) => (
            <Pressable
              key={action.label}
              role="button"
              onPress={() => {
                setMenu(false);
                action.onPress();
              }}
              style={styles.action}
            >
              {action.icon ? (
                <Icon
                  name={action.icon}
                  size={20}
                  color={action.destructive ? color.error : color.onSurface}
                />
              ) : null}
              <Text style={action.destructive ? styles.destructive : undefined}>
                {action.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function ToggleRow({
  title,
  subtitle,
  icon,
  value,
  onValueChange,
  disabled,
}: ToggleRowProps) {
  return (
    <View style={styles.row}>
      {icon ? <Icon name={icon} color={color.primary} /> : null}
      <View style={styles.rowText}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? (
          <Text variant="caption" style={styles.muted}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Switch
        aria-label={title}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ true: color.primary, false: color.outlineVariant }}
        thumbColor={color.background}
      />
    </View>
  );
}

export function TextRow({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  keyboardType,
  autoCapitalize,
  textContentType,
  maxLength,
  error,
  onSubmit,
  autoFocus,
}: TextRowProps) {
  const reveal = use(FieldFocus);
  return (
    <View style={styles.fieldRow}>
      <Text variant="caption" style={styles.muted}>
        {label}
      </Text>
      <TextInput
        aria-label={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={color.onSurfaceVariant}
        selectionColor={color.primary}
        multiline={multiline}
        keyboardType={keyboardType as KeyboardTypeOptions | undefined}
        autoCapitalize={autoCapitalize}
        textContentType={textContentType as TextInputProps['textContentType']}
        maxLength={maxLength}
        onSubmitEditing={onSubmit}
        autoFocus={autoFocus}
        onFocus={() => reveal?.()}
        style={[styles.input, multiline && styles.multiline]}
      />
      {error ? (
        <Text variant="caption" role="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function PickerRow<T extends string | number>({
  title,
  value,
  options,
  onChange,
  icon,
  iconColor,
  style = 'menu',
}: PickerRowProps<T>) {
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value)?.label ?? '';
  if (style === 'segmented') {
    return (
      <View style={styles.fieldRow}>
        {icon ? (
          <View style={styles.dateLine}>
            <Icon name={icon} size={22} color={iconColor ?? color.primary} />
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
          </View>
        ) : (
          <Text variant="caption" style={styles.muted}>
            {title}
          </Text>
        )}
        <Segments label={title} options={options} value={value} onChange={onChange} />
      </View>
    );
  }
  return (
    <View>
      <ListRow title={title} icon={icon} value={current} onPress={() => setOpen((o) => !o)} />
      {open ? (
        <View role="radiogroup" aria-label={title}>
          {options.map((option) => (
            <ListRow
              key={String(option.value)}
              title={option.label}
              checked={option.value === value}
              chevron={false}
              onPress={() => {
                setOpen(false);
                onChange(option.value);
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

export { DateRow } from './date-row';

export function StepperRow({
  title,
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  format,
  entry,
}: StepperRowProps & { entry?: SliderEntry }) {
  const shown = format ? format(value) : String(value);
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={styles.title}>{title}</Text>
        {entry ? (
          <EntryField title={title} shown={shown} entry={entry} />
        ) : (
          <Text variant="caption" style={styles.muted}>
            {shown}
          </Text>
        )}
      </View>
      <View style={styles.stepper}>
        <Pressable
          role="button"
          aria-label={`${title} −`}
          disabled={value - step < min - step / 2}
          onPress={() => onChange(Math.max(min, Number((value - step).toFixed(6))))}
          style={styles.stepperButton}
        >
          <Text style={styles.title}>−</Text>
        </Pressable>
        <Pressable
          role="button"
          aria-label={`${title} +`}
          disabled={value + step > max + step / 2}
          onPress={() => onChange(Math.min(max, Number((value + step).toFixed(6))))}
          style={styles.stepperButton}
        >
          <Text style={styles.title}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * The value, typed in place: a tap opens a field on it, Done or leaving it enters what was typed.
 */
function EntryField({
  title,
  shown,
  entry,
  aside,
}: {
  title: string;
  shown: string;
  entry: SliderEntry;
  /** At the row's end, beside the title (a slider row), not under it. */
  aside?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const done = useRef(false);
  if (text === null)
    return (
      <Pressable
        role="button"
        aria-label={`${title}: ${shown}`}
        hitSlop={space.sm}
        onPress={() => {
          done.current = false;
          setText(entry.text);
        }}
      >
        <Text variant="caption" style={styles.entryValue}>
          {shown}
        </Text>
      </Pressable>
    );
  const enter = () => {
    if (done.current) return;
    done.current = true;
    setText(null);
    if (entry.onSubmit(text) === false && entry.rejected) Alert.alert(title, entry.rejected);
  };
  return (
    <TextInput
      autoFocus
      value={text}
      onChangeText={setText}
      onSubmitEditing={enter}
      onBlur={enter}
      keyboardType={entry.decimal ? 'decimal-pad' : entry.signed ? 'numeric' : 'number-pad'}
      returnKeyType="done"
      selectTextOnFocus
      placeholder={entry.never}
      aria-label={title}
      style={[styles.input, styles.entryInput, aside && styles.entryAside]}
    />
  );
}

/**
 * Android: Material 3's slider under the title, the value at the row's end, typed in place from it
 * (O-16). The web keeps the stepper: the web app draws its own settings.
 */
export function SliderRow(props: SliderRowProps) {
  if (TrackSlider) return <SlidingRow {...props} Track={TrackSlider} />;
  const { icon: _icon, minIcon: _min, maxIcon: _max, tint: _tint, ...stepper } = props;
  return <StepperRow {...stepper} />;
}

function SlidingRow({
  title,
  icon,
  value,
  onChange,
  min = 0,
  max = 1,
  step,
  format,
  minIcon,
  maxIcon,
  tint = color.primary,
  entry,
  Track,
}: SliderRowProps & { Track: ComponentType<TrackSliderProps> }) {
  // As on iOS (list.ios.tsx): while dragging, and once let go until the caller's save is done, the
  // row shows the slider's own value, or the old one flicks back before the store has the new.
  const [held, setHeld] = useState<number | null>(null);
  const draft = useRef(value);
  /** The latest drag: an earlier save's end doesn't let go of a drag that came after it. */
  const drags = useRef(0);
  const dragging = useRef(false);
  const shown = held ?? value;
  const label = format ? format(shown) : String(shown);
  const snap = (next: number) =>
    step ? Number((min + Math.round((next - min) / step) * step).toFixed(6)) : next;
  const ends = { size: 20, color: color.onSurfaceVariant };
  return (
    <View style={styles.sliderRow}>
      <View style={styles.sliderHead}>
        {icon ? <Icon name={icon} color={color.primary} /> : null}
        <Text style={[styles.title, styles.grow]}>{title}</Text>
        {entry ? (
          <EntryField title={title} shown={label} entry={entry} aside />
        ) : (
          <Text variant="caption" style={styles.muted}>
            {label}
          </Text>
        )}
      </View>
      <View style={styles.sliderLine}>
        {minIcon ? <Icon name={minIcon} {...ends} /> : null}
        <Track
          value={shown}
          min={min}
          max={max}
          step={step}
          tint={tint}
          label={`${title}, ${label}`}
          onValueChange={(next) => {
            if (!dragging.current) {
              dragging.current = true;
              drags.current += 1;
            }
            draft.current = snap(next);
            setHeld(draft.current);
          }}
          onValueChangeFinished={() => {
            // Only a move saves: an end without one would save the draft of an earlier drag, older
            // than a value typed or set to never since (#88 follow-up, round 6, as on iOS).
            const moved = dragging.current;
            dragging.current = false;
            const drag = drags.current;
            const letGo = () => {
              if (drags.current === drag) setHeld(null);
            };
            if (!moved || draft.current === value) return letGo();
            // A failed save lets go too: the row shows the caller's value, the old one, again.
            void Promise.resolve(onChange(draft.current)).then(letGo, letGo);
          }}
        />
        {maxIcon ? <Icon name={maxIcon} {...ends} /> : null}
      </View>
    </View>
  );
}

/** App-drawn content inside a section (a profile chart, the attachments strip). */
export function ContentRow({ children, accessibilityLabel }: ContentRowProps) {
  return (
    <View style={styles.content} aria-label={accessibilityLabel}>
      {children}
    </View>
  );
}

export function EmptyState({ icon, title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={48} color={color.onSurfaceVariant} />
      <Text variant="title" role="heading" level={2} style={styles.emptyTitle}>
        {title}
      </Text>
      {description ? <Text style={[styles.muted, styles.center]}>{description}</Text> : null}
      {actionLabel && onAction ? (
        <Pressable role="button" onPress={onAction} style={styles.emptyAction}>
          <Text variant="label" style={styles.emptyActionText}>
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const RING = 40;
const RING_RADIUS = 17;
const RING_MAX_SCALE = 1.6;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * A score out of 100: a ring in its colour, filled to the score, the number inside (O-22); its
 * track a pale shade of the same colour, as the iOS system gauge draws it.
 */
function ScoreRing({ value, color: tint, label }: NonNullable<ListRowProps['score']>) {
  const filled = (Math.min(Math.max(value, 0), 100) / 100) * RING_LENGTH;
  // Growing with the text size, up to 1.6× (round 12, F-G19-score-digits-small-large-text).
  const scale = Math.min(Math.max(useWindowDimensions().fontScale, 1), RING_MAX_SCALE);
  const side = RING * scale;
  return (
    <View style={[styles.ring, { width: side, height: side }]} role="img" aria-label={label}>
      <Svg
        width={side}
        height={side}
        viewBox={`0 0 ${RING} ${RING}`}
        style={StyleSheet.absoluteFill}
      >
        <SvgCircle
          cx={RING / 2}
          cy={RING / 2}
          r={RING_RADIUS}
          stroke={tint}
          strokeOpacity={0.25}
          strokeWidth={3}
          fill="none"
        />
        {filled > 0 ? (
          <SvgCircle
            cx={RING / 2}
            cy={RING / 2}
            r={RING_RADIUS}
            stroke={tint}
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={`${filled} ${RING_LENGTH}`}
            fill="none"
            transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
          />
        ) : null}
      </Svg>
      <Text variant="caption" style={styles.ringText} maxFontSizeMultiplier={RING_MAX_SCALE}>
        {String(value)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: color.surface },
  listContent: { padding: space.md, gap: space.lg, paddingBottom: space.xxxl },
  section: { gap: space.xs },
  sectionTitle: { color: color.onSurfaceVariant, paddingHorizontal: space.md },
  card: { backgroundColor: color.background, borderRadius: radius.md, overflow: 'hidden' },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider },
  footer: { color: color.onSurfaceVariant, paddingHorizontal: space.md },
  row: {
    minHeight: size.touch + space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  rowText: { flex: 1, gap: 2 },
  accent: { width: 10, height: 10, borderRadius: radius.pill },
  title: { ...typeScale.body, color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  track: {
    height: 4,
    marginTop: space.xxs,
    borderRadius: radius.pill,
    backgroundColor: color.neutralContainer,
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: color.primary },
  accessory: { padding: space.xxs },
  destructive: { color: color.error },
  pressed: { backgroundColor: color.neutralContainer },
  disabled: { opacity: 0.38 },
  iconColumn: { width: size.icon, alignItems: 'center', overflow: 'visible' },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    backgroundColor: color.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: color.onContrast, lineHeight: 18 },
  ring: { alignItems: 'center', justifyContent: 'center' },
  ringText: { fontVariant: ['tabular-nums'], fontWeight: '600' },
  actions: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider },
  action: {
    minHeight: size.touch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.xl,
  },
  fieldRow: { paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xxs },
  input: {
    ...fieldType.body,
    color: color.onSurface,
    minHeight: size.touch - space.xs,
    paddingVertical: space.xs,
  },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  dateLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  error: { color: color.error },
  stepper: { flexDirection: 'row', gap: space.xs },
  entryValue: { color: color.primary },
  entryInput: { paddingVertical: space.xxs, marginTop: space.xxs },
  // As tall as the value it replaces: a taller field pushed the slider down while typing.
  entryAside: { marginTop: 0, minHeight: 0, paddingVertical: 0, minWidth: 72, textAlign: 'right' },
  sliderRow: { paddingHorizontal: space.md, paddingTop: space.sm, gap: space.xxs },
  sliderHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  sliderLine: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  grow: { flex: 1 },
  stepperButton: {
    width: 44,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: color.neutralContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: space.md },
  empty: { alignItems: 'center', gap: space.sm, padding: space.xxl },
  emptyTitle: { textAlign: 'center' },
  center: { textAlign: 'center' },
  emptyAction: {
    marginTop: space.sm,
    minHeight: size.touch,
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
    backgroundColor: color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyActionText: { color: color.onFab },
});
