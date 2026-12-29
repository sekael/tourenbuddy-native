import {
  Button,
  Circle,
  ContextMenu,
  DatePicker,
  Form,
  Gauge,
  Host,
  HStack,
  Image,
  List,
  Menu,
  Picker,
  ProgressView,
  RNHostView,
  Section,
  Spacer,
  Stepper,
  Slider,
  SwipeActions,
  Text as SwiftText,
  TextField,
  Toggle,
  VStack,
  ZStack,
  ContentUnavailableView,
} from '@expo/ui/swift-ui';
import {
  accessibilityHidden,
  accessibilityLabel as a11yLabel,
  accessibilityValue,
  autocorrectionDisabled,
  buttonStyle,
  contentShape,
  datePickerStyle,
  disabled as disabledModifier,
  fixedSize,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
  keyboardType as keyboardTypeModifier,
  listRowBackground,
  listSectionMargins,
  listSectionSpacing,
  listStyle,
  lineLimit,
  monospacedDigit,
  opacity,
  onSubmit as onSubmitModifier,
  pickerStyle,
  refreshable,
  scaleEffect,
  shapes,
  tag,
  textContentType as textContentTypeModifier,
  textInputAutocapitalization,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import {
  Children,
  isValidElement,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, useWindowDimensions, View } from 'react-native';
import { create } from 'zustand';

import { useFormatter } from '@/core/i18n/format';
import { color, space } from '@/core/theme/tokens';

import { Avatar } from './avatar';
import { Icon } from './icon';
import { icons, type IconName } from './icons';
import { InSwiftUIList } from './in-list';
import { PageFit } from './page-fit';
import { Segments } from './segments';
import { Text } from './text';
import { useFieldText } from './use-field-text';
import type {
  ContentRowProps,
  DateRowProps,
  EmptyStateProps,
  GroupedListProps,
  ListRowProps,
  ListSectionProps,
  PickerRowProps,
  RowAction,
  SliderRowProps,
  StepperRowProps,
  TextRowProps,
  ToggleRowProps,
} from './list';

/** A disabled red row's fade, Material's disabled opacity. */
const DISABLED_OPACITY = 0.38;

/**
 * Grouped lists and forms on iOS (adaptive-lists-forms, D5): one SwiftUI `List` (inset grouped) or
 * `Form` per screen, rows built from system views, so separators, row heights, swipe actions,
 * context menus, Dynamic Type, haptics and VoiceOver are the system's own.
 */
const secondary = foregroundStyle({ type: 'hierarchical', style: 'secondary' });
const tertiary = foregroundStyle({ type: 'hierarchical', style: 'tertiary' });
// Symbols differ in width; a fixed column keeps every row's text on one left edge, as in Settings.
const iconFrame = frame({ width: 28 });
// A second line wraps in full: beside a switch, SwiftUI would rather cut it with "…".
const wraps = fixedSize({ horizontal: false, vertical: true });
/**
 * A row's text in full (#100). In German, SwiftUI hyphenates on its own, and now and then gives
 * the row a line less than the hyphenated text takes: its end is cut with "…" (an inbox row
 * lost the app's words after a sender's name). Word joiners between letters leave no place for a
 * hyphen, so a word moves to the next line whole and one longer than a line breaks where the
 * line ends, as on the web. VoiceOver and the tests read the text as it is.
 */
const whole = (text: string) => ({
  modifiers: [wraps, a11yLabel(text)],
  children: text.replace(/(?<=[\p{L}\p{N}])(?=[\p{L}\p{N}])/gu, '\u2060'),
});
/** How far a score's ring grows with the text size. */
const RING_MAX_SCALE = 1.6;
const ROW_ICON = 22;
/**
 * A thumb's target (44 pt) around an icon-only button's symbol, which stays at the row's trailing
 * edge: the symbol alone was too small to hit.
 */
const thumbTarget = [
  frame({ minWidth: 44, minHeight: 44, alignment: 'trailing' }),
  contentShape(shapes.rectangle()),
];
/** iOS's first accessibility text size (AX1) as React Native's font scale; the larger ones beyond. */
const ACCESSIBILITY_SCALE = 1.7;

/**
 * A row's icon: the app's own glyph set (the PWA's Material Symbols), drawn by React Native inside
 * the SwiftUI row, so rows wear the same icons as the rest of the app. System-drawn menus keep
 * their SF Symbols.
 */
function RowIcon({ name, tint: tintColor }: { name: IconName; tint: string }) {
  return (
    <ZStack modifiers={[iconFrame]}>
      <RNHostView matchContents>
        <View style={styles.rowIcon}>
          <Icon name={name} size={ROW_ICON} color={tintColor} />
        </View>
      </RNHostView>
    </ZStack>
  );
}

export function GroupedList({ children, form, onRefresh, header, testID }: GroupedListProps) {
  const Container = form ? Form : List;
  const modifiers = [
    ...(form ? [] : [listStyle('insetGrouped')]),
    listSectionSpacing('compact'),
    ...(onRefresh ? [refreshable(onRefresh)] : []),
    tint(color.primary),
  ];
  return (
    <Host style={styles.host} testID={testID}>
      <Container modifiers={modifiers}>
        {header ? (
          <Section>
            <ContentRow>{header}</ContentRow>
          </Section>
        ) : null}
        <InSwiftUIList.Provider value>{children}</InSwiftUIList.Provider>
      </Container>
    </Host>
  );
}

export function ListSection({ title, footer, children }: ListSectionProps) {
  const fit = useContext(PageFit);
  const rows = Children.toArray(children).filter(isValidElement);
  if (rows.length === 0) return null;
  return (
    <Section
      // In a sheet as tall as its page, the sections sit close under the bar and to each other.
      modifiers={fit ? [listSectionMargins({ edges: 'vertical', length: space.xs })] : undefined}
      // SwiftUI builds a section with and without a footer (or title) as different views, so its
      // rows are made anew when one comes or goes; the rows' app-drawn icons are remounted with
      // them, or they stay blank.
      key={`${title ? 'title' : ''}-${footer ? 'footer' : ''}`}
      title={title}
      footer={footer ? <SwiftText modifiers={[secondary]}>{footer}</SwiftText> : undefined}
    >
      {rows}
    </Section>
  );
}

function actionButtons(actions: RowAction[], { swipe = false } = {}) {
  return actions.map((action) => (
    <Button
      key={action.label}
      label={action.label}
      systemImage={action.icon ? icons[action.icon].sf : undefined}
      // A destructive swipe button makes SwiftUI take the row out at once, while the app first
      // asks and removes it later: the list's rows no longer add up and the app quits. A swipe
      // shows red by its tint alone; menus keep the role.
      role={action.destructive && !swipe ? 'destructive' : undefined}
      // The list's tint would paint a destructive swipe blue: it is red, as in Mail.
      modifiers={action.destructive ? [tint(color.error)] : undefined}
      onPress={action.onPress}
    />
  ));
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
  badge: count,
  score,
  checked,
  disabled,
  swipeActions,
  leadingSwipeActions,
  contextActions,
  menu,
  accent,
  accessory,
  accessibilityLabel,
}: ListRowProps) {
  const { fontScale } = useWindowDimensions();
  const ringScale = Math.min(Math.max(fontScale, 1), RING_MAX_SCALE);
  // At the accessibility text sizes a value beside the title leaves neither room (Kalen-der-Sy…):
  // it goes under the title instead, as Settings does.
  const stacked = !!value && fontScale >= ACCESSIBILITY_SCALE;
  const showChevron = chevron ?? (!!onPress && !destructive && !menu);
  // A button in a list paints its label in the tint; only a plain action ("Rundtour") keeps it.
  // A row that opens something or is one of a choice reads in the label colour, as in Settings.
  const action = !!onPress && !showChevron && checked === undefined;
  const label = (
    <HStack
      spacing={12}
      modifiers={[
        ...(action ? [] : [foregroundStyle('primary')]),
        // A red label (and its app-drawn icon) keeps its colour when disabled, where SwiftUI greys
        // other rows: faded as Material does, or a shut "Delete for good" looks open (#89). Always
        // there, its value alone changes, so the row is not rebuilt.
        opacity(destructive && disabled ? DISABLED_OPACITY : 1),
      ]}
    >
      {accent ? (
        // A status dot at the leading edge (owner, 2026-12-18: dots over bars).
        <Circle modifiers={[foregroundStyle(accent), frame({ width: 10, height: 10 })]} />
      ) : null}
      {avatar ? (
        // In place of an icon (a friend among contacts), the avatar keeps the icon's column, so
        // titles line up; alone (who the user is), it takes its own width.
        <ZStack modifiers={icon ? [iconFrame] : undefined}>
          <RNHostView matchContents>
            <View pointerEvents="none">
              <Avatar {...avatar} />
            </View>
          </RNHostView>
        </ZStack>
      ) : icon ? (
        <RowIcon name={icon} tint={iconColor ?? (destructive ? color.error : color.primary)} />
      ) : null}
      <VStack alignment="leading" spacing={2}>
        {/* Never cut after two lines: that hid the end of a name, and in the inbox everything
            the app says after a sender's. */}
        <SwiftText
          modifiers={[
            foregroundStyle(destructive ? color.error : { type: 'hierarchical', style: 'primary' }),
            ...whole(title).modifiers,
          ]}
        >
          {whole(title).children}
        </SwiftText>
        {subtitle ? (
          <SwiftText
            modifiers={[
              font({ textStyle: 'subheadline' }),
              secondary,
              ...whole(subtitle).modifiers,
            ]}
          >
            {whole(subtitle).children}
          </SwiftText>
        ) : null}
        {note ? (
          <SwiftText
            modifiers={[font({ textStyle: 'caption' }), secondary, ...whole(note).modifiers]}
          >
            {whole(note).children}
          </SwiftText>
        ) : null}
        {stacked && value ? (
          <SwiftText modifiers={[secondary, ...whole(value).modifiers]}>
            {whole(value).children}
          </SwiftText>
        ) : null}
        {progress !== undefined ? (
          <ProgressView value={Math.min(Math.max(progress, 0), 1)} />
        ) : null}
      </VStack>
      <Spacer />
      {value && !stacked ? (
        <SwiftText modifiers={[secondary, lineLimit(1)]}>{value}</SwiftText>
      ) : null}
      {/* A count as Settings shows one, before the chevron: text in the row, not SwiftUI's badge,
          a modifier that comes and goes with the count. */}
      {count ? <SwiftText modifiers={[secondary, lineLimit(1)]}>{count}</SwiftText> : null}
      {score ? (
        // A score out of 100 as the system's ring, in the status colour of the dot (O-22).
        <Gauge
          value={score.value}
          min={0}
          max={100}
          currentValueLabel={
            <SwiftText modifiers={[monospacedDigit()]}>{String(score.value)}</SwiftText>
          }
          modifiers={[
            gaugeStyle('circularCapacity'),
            tint(score.color),
            // The system's ring at three quarters, its frame with it: sized to a row's text, and
            // growing with the text size up to 1.6× (round 12, F-G19-score-digits-small-large-text).
            scaleEffect(0.75 * ringScale),
            frame({ width: 44 * ringScale, height: 44 * ringScale }),
            a11yLabel(score.label),
          ]}
        />
      ) : null}
      {checked ? <Image systemName="checkmark" size={15} color={color.primary} /> : null}
      {showChevron ? (
        <Image
          systemName="chevron.forward"
          size={13}
          modifiers={[tertiary, font({ weight: 'semibold' })]}
        />
      ) : null}
      {accessory?.icon ? (
        // Borderless, so only this button takes its tap, as an App Store download's stop.
        <Button
          onPress={accessory.onPress}
          role={accessory.destructive ? 'destructive' : undefined}
          modifiers={[buttonStyle('borderless'), a11yLabel(accessory.label)]}
        >
          <Image
            systemName={icons[accessory.icon].sf}
            modifiers={[
              // Grows with the text size, unlike a fixed point size.
              font({ textStyle: accessory.destructive ? 'title3' : 'title' }),
              // In the brand colour, as the App Store's stop (red when it deletes): the row's
              // label colour would win a tint.
              foregroundStyle(accessory.destructive ? color.error : color.primary),
              ...thumbTarget,
            ]}
          />
        </Button>
      ) : null}
    </HStack>
  );

  const modifiers = [
    // Always there, only its value changes: a modifier that comes and goes rebuilds the row, and
    // its app-drawn icon with it stays blank (a contact's delete row while a number saves).
    disabledModifier(!!disabled),
    ...(accessibilityLabel ? [a11yLabel(accessibilityLabel)] : []),
  ];

  let row: ReactElement = menu?.length ? (
    <Menu label={label} modifiers={modifiers}>
      {actionButtons(menu)}
    </Menu>
  ) : onPress ? (
    <Button onPress={onPress} role={destructive ? 'destructive' : undefined} modifiers={modifiers}>
      {label}
    </Button>
  ) : (
    <HStack modifiers={modifiers}>{label}</HStack>
  );

  if (contextActions?.length) {
    row = (
      <ContextMenu>
        <ContextMenu.Trigger>{row}</ContextMenu.Trigger>
        <ContextMenu.Items>{actionButtons(contextActions)}</ContextMenu.Items>
      </ContextMenu>
    );
  }
  if (swipeActions?.length || leadingSwipeActions?.length) {
    row = (
      <SwipeActions>
        {row}
        {leadingSwipeActions?.length ? (
          <SwipeActions.Actions edge="leading">
            {actionButtons(leadingSwipeActions, { swipe: true })}
          </SwipeActions.Actions>
        ) : null}
        {swipeActions?.length ? (
          <SwipeActions.Actions edge="trailing">
            {actionButtons(swipeActions, { swipe: true })}
          </SwipeActions.Actions>
        ) : null}
      </SwipeActions>
    );
  }
  return row;
}

export function ToggleRow({
  title,
  subtitle,
  icon,
  value,
  onValueChange,
  disabled,
}: ToggleRowProps) {
  // The icon sits beside the switch, not in its label: the system draws a toggle's label itself,
  // where an app-drawn view does not show.
  const toggle = (
    <Toggle
      isOn={value}
      onIsOnChange={onValueChange}
      modifiers={[tint(color.primary), disabledModifier(!!disabled)]}
    >
      <VStack alignment="leading" spacing={2}>
        <SwiftText modifiers={[wraps]}>{title}</SwiftText>
        {subtitle ? (
          <SwiftText modifiers={[font({ textStyle: 'subheadline' }), secondary, wraps]}>
            {subtitle}
          </SwiftText>
        ) : null}
      </VStack>
    </Toggle>
  );
  if (!icon) return toggle;
  return (
    <HStack spacing={12}>
      <RowIcon name={icon} tint={color.primary} />
      {toggle}
    </HStack>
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
  hint,
  onSubmit,
  autoFocus,
}: TextRowProps) {
  const { text, onTextChange } = useFieldText(value, onChangeText);

  const modifiers = [
    ...(keyboardType ? [keyboardTypeModifier(keyboardType)] : []),
    ...(autoCapitalize
      ? [textInputAutocapitalization(autoCapitalize === 'none' ? 'never' : autoCapitalize)]
      : []),
    ...(textContentType ? [textContentTypeModifier(textContentType)] : []),
    ...(keyboardType === 'email-address' || keyboardType === 'url'
      ? [autocorrectionDisabled()]
      : []),
    ...(onSubmit ? [onSubmitModifier(onSubmit)] : []),
    a11yLabel(label),
  ];

  return (
    // The name stays above the field once it is filled (a bare "1649" says nothing); VoiceOver
    // reads it from the field.
    <VStack alignment="leading" spacing={2}>
      <SwiftText
        modifiers={[
          font({ textStyle: 'caption' }),
          foregroundStyle(color.onSurfaceVariant),
          accessibilityHidden(true),
        ]}
      >
        {label}
      </SwiftText>
      <TextField
        text={text}
        placeholder={placeholder ?? label}
        axis={multiline ? 'vertical' : 'horizontal'}
        maxLength={maxLength}
        autoFocus={autoFocus}
        onTextChange={onTextChange}
        modifiers={modifiers}
      />
      {error ? (
        <SwiftText modifiers={[font({ textStyle: 'footnote' }), foregroundStyle(color.error)]}>
          {error}
        </SwiftText>
      ) : null}
      {hint ? (
        <SwiftText
          modifiers={[font({ textStyle: 'footnote' }), foregroundStyle(color.onSurfaceVariant)]}
        >
          {hint}
        </SwiftText>
      ) : null}
    </VStack>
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
  if (style === 'segmented' && icon) {
    // Headed by its glyph and title, in line with the rows' own; the parts are the app's, since
    // the system's segmented control can't grey out one part.
    return (
      <ContentRow>
        <View style={styles.choice}>
          <View style={styles.choiceHead}>
            <View style={styles.choiceIcon}>
              <Icon name={icon} size={ROW_ICON} color={iconColor ?? color.primary} />
            </View>
            <Text numberOfLines={1}>{title}</Text>
          </View>
          <Segments label={title} options={options} value={value} onChange={onChange} />
        </View>
      </ContentRow>
    );
  }
  return (
    <Picker
      label={title}
      systemImage={icon ? icons[icon].sf : undefined}
      selection={value}
      onSelectionChange={(next) => onChange(next as T)}
      modifiers={[pickerStyle(style), tint(color.primary)]}
    >
      {options.map((option) => (
        <SwiftText key={String(option.value)} modifiers={[tag(option.value)]}>
          {option.label}
        </SwiftText>
      ))}
    </Picker>
  );
}

/**
 * The one date row whose calendar is open, by its title: opening another closes it, as in
 * Reminders. Not by `useId`: a section rebuilt around its rows (a footer came with the end date)
 * mounts them anew under new ids, and the calendar just opened closed again.
 * ponytail: two date rows with one title on screen at once would open together; key by an explicit
 * id if that ever happens.
 */
const useOpenDateRow = create<{ title: string | null }>(() => ({ title: null }));
/** Date rows mounted per title, so a row rebuilt in place keeps its calendar. */
const mountedDateRows = new Map<string, number>();

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
};
const TIME_FORMAT: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };

/**
 * A date or time as Reminders shows one: the row reads the value, a tap opens the calendar (a time:
 * the wheel) in the list under it. Not the compact picker's popover: a tap meant to close it also
 * reached the row below (a partner chip got selected). An unset row sets today, or the earliest
 * allowed day, and opens; a set one that may be empty has a clear button in sight.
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
  const { formatDate } = useFormatter();
  const { fontScale } = useWindowDimensions();
  // At the accessibility text sizes the value goes under the title, as in ListRow and Settings.
  const stacked = fontScale >= ACCESSIBILITY_SCALE;
  const open = useOpenDateRow((state) => state.title === title) && !!value;
  const close = () => useOpenDateRow.setState({ title: null });
  // A row that leaves (the form closed) takes its calendar along, or the next form opens with it;
  // one rebuilt in place (unmounted and mounted in one commit) keeps it.
  useEffect(() => {
    mountedDateRows.set(title, (mountedDateRows.get(title) ?? 0) + 1);
    return () => {
      mountedDateRows.set(title, (mountedDateRows.get(title) ?? 1) - 1);
      queueMicrotask(() => {
        if (!mountedDateRows.get(title) && useOpenDateRow.getState().title === title) {
          useOpenDateRow.setState({ title: null });
        }
      });
    };
  }, [title]);

  const titleText = (
    <SwiftText
      // Unset, the row reads as the action that sets it; set, as a value, as in Settings.
      modifiers={[
        foregroundStyle(value ? 'primary' : { type: 'hierarchical', style: 'primary' }),
        ...(stacked ? [wraps] : []),
      ]}
    >
      {title}
    </SwiftText>
  );
  const valueText = (
    <SwiftText
      // A value in grey, as Settings shows one, in the tint while its calendar is open, as
      // Calendar marks the date being changed. A relative grey would take the button's tint.
      modifiers={[
        value ? foregroundStyle(open ? color.primary : color.onSurfaceVariant) : secondary,
        stacked ? wraps : lineLimit(1),
      ]}
    >
      {value ? formatDate(value, mode === 'date' ? DATE_FORMAT : TIME_FORMAT) : (placeholder ?? '')}
    </SwiftText>
  );
  const row = (
    <HStack spacing={12}>
      <Button
        onPress={() => {
          if (!value) onChange(minimumDate ?? new Date());
          useOpenDateRow.setState({ title: open ? null : title });
        }}
      >
        <HStack>
          {stacked ? (
            <VStack alignment="leading" spacing={2}>
              {titleText}
              {valueText}
            </VStack>
          ) : (
            titleText
          )}
          <Spacer />
          {stacked ? null : valueText}
        </HStack>
      </Button>
      {value && onClear ? (
        // Borderless, so only this button takes its tap and the row keeps the rest.
        <Button
          onPress={() => {
            close();
            onClear();
          }}
          modifiers={[buttonStyle('borderless'), ...(clearLabel ? [a11yLabel(clearLabel)] : [])]}
        >
          <Image
            systemName="xmark.circle.fill"
            modifiers={[
              // Grows with the text size, unlike a fixed point size.
              font({ textStyle: 'title3' }),
              // Grey as a search field's clear: a relative style would take the button's tint.
              foregroundStyle(color.onSurfaceVariant),
              ...thumbTarget,
            ]}
          />
        </Button>
      ) : null}
    </HStack>
  );
  if (!open) return row;
  return (
    <>
      {row}
      <DatePicker
        selection={value}
        range={minimumDate ? { start: minimumDate } : undefined}
        displayedComponents={[mode === 'date' ? 'date' : 'hourAndMinute']}
        onDateChange={onChange}
        modifiers={[
          datePickerStyle(mode === 'date' ? 'graphical' : 'wheel'),
          tint(color.primary),
          a11yLabel(title),
        ]}
      />
    </>
  );
}

export function StepperRow({
  title,
  value,
  onChange,
  min,
  max,
  step = 1,
  format,
}: StepperRowProps) {
  // SwiftUI's Stepper here counts in whole numbers: count in steps, so 0.5–1.5 by 0.1 works.
  const steps = (n: number) => Math.round(n / step);
  return (
    <Stepper
      label={format ? `${title}: ${format(value)}` : `${title}: ${value}`}
      value={steps(value)}
      step={1}
      min={min === undefined ? undefined : steps(min)}
      max={max === undefined ? undefined : steps(max)}
      onValueChange={(n) => onChange(Number((n * step).toFixed(6)))}
      // VoiceOver reads the value as shown ("1.1×"), not the count of steps.
      modifiers={[accessibilityValue(format ? format(value) : String(value))]}
    />
  );
}

/** How long the values of a drag stand still before it counts as let go (see `SliderRow`). */
const SLIDER_SETTLE_MS = 800;

/**
 * A value along a range, as Settings' brightness: the title and the value on top, the system's
 * slider between the slow and the fast end's icons below. It saves when the finger lifts, not on
 * every step of a drag.
 */
export function SliderRow({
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
  tint: tintColor = color.primary,
  entry,
}: SliderRowProps) {
  const { t } = useTranslation();
  // While dragging, and once let go until the caller's save is done, the row shows the slider's own
  // value: the caller's (a store written when the server answers) is still the old one meanwhile,
  // and showing it flicked the slider back before it jumped to the new value.
  const [held, setHeld] = useState<number | null>(null);
  const draft = useRef(value);
  /** The latest drag: an earlier save's end doesn't let go of a drag that came after it. */
  const drags = useRef(0);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  /**
   * Whether the slider moved since it was last let go of. A tap on the thumb sends only the end of
   * editing (iOS 26, logged on the simulator): without a move it saves nothing, or the draft of an
   * earlier drag, older than a value typed or set to never since, came back (#88 follow-up, round
   * 6, F-G1-nie-slider-touch).
   */
  const moved = useRef(false);
  const shown = held ?? value;
  const letGoOf = () => {
    clearTimeout(settle.current);
    const drag = drags.current;
    const letGo = () => {
      if (drags.current === drag) setHeld(null);
    };
    if (!moved.current || draft.current === value) return letGo();
    moved.current = false;
    // A failed save lets go too: the row shows the caller's value, the old one, again.
    void Promise.resolve(onChange(draft.current)).then(letGo, letGo);
  };
  const label = format ? format(shown) : String(shown);
  return (
    <VStack alignment="leading" spacing={space.sm}>
      <HStack spacing={12}>
        {icon ? <RowIcon name={icon} tint={color.primary} /> : null}
        <SwiftText modifiers={[wraps]}>{title}</SwiftText>
        <Spacer />
        {entry ? (
          // Typed instead: the system's prompt on a number pad, its field empty (a prefilled one
          // can't be selected, so typing added to the old value: "5035"); the message names the
          // value now, unset is a button of its own. Borderless, so only the value opens it, not
          // a tap anywhere in the row.
          <Button
            label={label}
            onPress={() =>
              Alert.prompt(
                entry.title ?? title,
                entry.hint,
                [
                  {
                    text: t('common.done'),
                    onPress: (text?: string) => {
                      // Nothing typed, or refused: say why, never close without a word.
                      const ok = text?.trim() ? entry.onSubmit(text) : false;
                      if (ok === false && entry.rejected)
                        Alert.alert(entry.title ?? title, entry.rejected);
                    },
                  },
                  ...(entry.never
                    ? [{ text: entry.never, onPress: () => entry.onSubmit('') }]
                    : []),
                  { text: t('common.cancel'), style: 'cancel' },
                ],
                'plain-text',
                '',
                entry.decimal
                  ? 'decimal-pad'
                  : entry.signed
                    ? 'numbers-and-punctuation'
                    : 'number-pad',
              )
            }
            modifiers={[
              buttonStyle('borderless'),
              monospacedDigit(),
              a11yLabel(`${title}: ${label}`),
            ]}
          />
        ) : (
          <SwiftText modifiers={[secondary, monospacedDigit()]}>{label}</SwiftText>
        )}
      </HStack>
      <Slider
        value={shown}
        min={min}
        max={max}
        step={step}
        onValueChange={(next) => {
          draft.current = next;
          moved.current = true;
          setHeld(next);
          // A drag that starts on the track, not the thumb, never says it ended (iOS 26): a
          // pause in the values lets go of it too, or the pace sprang back at the next launch
          // (#88 follow-up, round 3, F-G6-tempo-not-saved).
          clearTimeout(settle.current);
          settle.current = setTimeout(letGoOf, SLIDER_SETTLE_MS);
        }}
        onEditingChanged={(editing) => {
          if (!editing) return letGoOf();
          drags.current += 1;
          draft.current = shown;
          moved.current = false;
        }}
        minimumValueLabel={
          minIcon ? <Image systemName={icons[minIcon].sf} modifiers={[secondary]} /> : undefined
        }
        maximumValueLabel={
          maxIcon ? <Image systemName={icons[maxIcon].sf} modifiers={[secondary]} /> : undefined
        }
        modifiers={[tint(tintColor), a11yLabel(title), accessibilityValue(label)]}
      />
    </VStack>
  );
}

/** App-drawn content inside a section: React Native inside the SwiftUI row. */
export function ContentRow({ children, accessibilityLabel }: ContentRowProps) {
  const { fontScale } = useWindowDimensions();
  return (
    // A text size changed while the row is just off screen could leave it at its old height, the
    // content cut off below (the season chips at the largest sizes). Made anew at each text size,
    // it is measured as on first show. Nothing in these rows keeps state of its own.
    // ponytail: remount, not a fix of `RNHostView`'s sizing in `@expo/ui`; drop it once that
    // follows a text size change on its own (#71).
    <RNHostView key={fontScale} matchContents={{ vertical: true }}>
      <View accessibilityLabel={accessibilityLabel}>{children as ReactNode}</View>
    </RNHostView>
  );
}

export function EmptyState({ icon, title, description, actionLabel, onAction }: EmptyStateProps) {
  const inList = useContext(InSwiftUIList);
  const view = (
    <ContentUnavailableView
      title={title}
      systemImage={icons[icon].sf}
      description={description}
      actions={
        actionLabel && onAction ? (
          <Button label={actionLabel} onPress={onAction} modifiers={[tint(color.primary)]} />
        ) : undefined
      }
      // In a list it is a row of its own, on the list's background rather than a card.
      modifiers={inList ? [listRowBackground('clear')] : undefined}
    />
  );
  return inList ? view : <Host style={styles.host}>{view}</Host>;
}

const styles = StyleSheet.create({
  host: { flex: 1 },
  rowIcon: { width: ROW_ICON, height: ROW_ICON },
  choice: { gap: space.sm, paddingVertical: space.xxs },
  // The icon column and gap of a SwiftUI row (`iconFrame`, spacing 12), so titles line up.
  choiceHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  choiceIcon: { width: 28, alignItems: 'center' },
});
