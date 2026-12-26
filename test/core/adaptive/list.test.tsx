import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Fragment, useEffect, useState } from 'react';
import { Dimensions } from 'react-native';

import '@/core/i18n';

import {
  ContentRow,
  DateRow,
  ListRow,
  ListSection,
  PickerRow,
  SliderRow,
  StepperRow,
} from '@/core/adaptive/list';

import { asRead } from '../../support/as-read';
import { swiftButton } from '../../support/swift-ui';

describe('ListSection on iOS', () => {
  it('should remount its rows when the footer comes or goes, so their drawn icons show again', async () => {
    const mounts = jest.fn();
    function Row() {
      useEffect(() => mounts(), []);
      return null;
    }
    const section = (footer?: string) => (
      <ListSection footer={footer}>
        <Row />
      </ListSection>
    );

    const view = await render(section());
    await view.rerender(section('Only you see this tour'));
    await view.rerender(section('Still only you'));
    await view.rerender(section());

    // Mounted at first, again with the footer, not for a new footer text, again without it.
    expect(mounts).toHaveBeenCalledTimes(3);
  });
});

describe('ContentRow on iOS', () => {
  const initial = { window: Dimensions.get('window'), screen: Dimensions.get('screen') };
  const textSize = (fontScale: number) =>
    act(() => Dimensions.set({ ...initial, window: { ...initial.window, fontScale } }));

  afterEach(() => textSize(initial.window.fontScale));

  it('should mount its content anew at each new text size, so the row is measured again', async () => {
    const mounts = jest.fn();
    function Content() {
      useEffect(() => mounts(), []);
      return null;
    }
    const view = await render(
      <ContentRow>
        <Content />
      </ContentRow>,
    );

    await view.rerender(
      <ContentRow>
        <Content />
      </ContentRow>,
    );
    await textSize(2.35);
    await textSize(2.35);

    // At first, then once for the new text size: not for a render or an unchanged size.
    expect(mounts).toHaveBeenCalledTimes(2);
  });
});

describe('ListRow on iOS', () => {
  it('should paint a destructive swipe red without the role that makes SwiftUI drop the row', async () => {
    const remove = {
      label: 'Delete region',
      icon: 'delete' as const,
      destructive: true,
      onPress: jest.fn(),
    };
    await render(<ListRow title="Lauterbrunnen" swipeActions={[remove]} />);

    // A destructive role would take the row out before the app has asked and removed it.
    const [swipe] = screen.container.queryAll((node) => node.props.label === 'Delete region');
    expect(swipe!.props.role).toBeUndefined();
    expect(swipe!.props.modifiers).toEqual([expect.objectContaining({ $type: 'tint' })]);
  });

  it('should keep its modifiers while disabled comes and goes, so its drawn icon stays', async () => {
    const row = (disabled: boolean) => (
      <ListRow
        title="Delete contact"
        icon="delete"
        destructive
        disabled={disabled}
        onPress={jest.fn()}
      />
    );
    const types = () =>
      screen.container
        .queryAll((node) => Array.isArray(node.props.modifiers) && !!node.props.onButtonPress)[0]!
        .props.modifiers.map((m: { $type: string }) => m.$type);

    const view = await render(row(false));
    const before = types();
    await view.rerender(row(true));

    // A modifier added or dropped makes SwiftUI build the row anew, and the icon with it blank.
    expect(types()).toEqual(before);
  });

  it('should show a count as text, its modifiers kept as it drops to none', async () => {
    const row = (count: number) => (
      <ListRow title="Friend requests" icon="group" badge={count} onPress={jest.fn()} />
    );
    const types = () =>
      screen.container
        .queryAll((node) => Array.isArray(node.props.modifiers) && !!node.props.onButtonPress)[0]!
        .props.modifiers.map((m: { $type: string }) => m.$type);
    const counts = () => screen.container.queryAll((node) => node.props.text === '1');

    const view = await render(row(1));
    const before = types();
    expect(counts()).toHaveLength(1);
    await view.rerender(row(0));

    // SwiftUI's badge would come and go with the count: the row built anew, its icon blank.
    expect(types()).toEqual(before);
    expect(counts()).toHaveLength(0);
  });

  // Review round 9: an inbox row cut after two lines showed the sender's name and none of the
  // app's own words after it.
  it('should not limit the lines of its title, however long', async () => {
    const title = `${'Donaudampfschifffahrtsgesellschaft '.repeat(4)}sent you a friend request`;
    await render(<ListRow title={title} icon="person_add" onPress={jest.fn()} />);

    const [text] = screen.container.queryAll((node) => asRead(node.props.text ?? '') === title);
    const types = text!.props.modifiers.map((m: { $type: string }) => m.$type);
    expect(types).not.toContain('lineLimit');
    expect(types).toContain('fixedSize');
  });

  // The same round: German hyphenation gave a row a line too few, and "…" took its last words.
  it('should leave iOS no place to hyphenate a word, and read the text as it is', async () => {
    await render(<ListRow title="«Tour 2a» ist in 5 Tagen" subtitle="Corno-Gries" />);

    const texts = screen.container
      .queryAll((node) => typeof node.props.text === 'string')
      .map((node) => node.props.text);
    expect(texts).toEqual([
      '«T\u2060o\u2060u\u2060r 2\u2060a» i\u2060s\u2060t i\u2060n 5 T\u2060a\u2060g\u2060e\u2060n',
      'C\u2060o\u2060r\u2060n\u2060o-G\u2060r\u2060i\u2060e\u2060s',
    ]);
    const labels = screen.container
      .queryAll((node) => typeof node.props.text === 'string')
      .map(
        (node) =>
          node.props.modifiers.find((m: { $type: string }) => m.$type === 'accessibilityLabel')
            .label,
      );
    expect(labels).toEqual(['«Tour 2a» ist in 5 Tagen', 'Corno-Gries']);
  });

  it('should keep the destructive role in a menu, where it only paints the item red', async () => {
    const remove = {
      label: 'Delete region',
      icon: 'delete' as const,
      destructive: true,
      onPress: jest.fn(),
    };
    await render(<ListRow title="Lauterbrunnen" menu={[remove]} />);

    const [item] = screen.container.queryAll((node) => node.props.label === 'Delete region');
    expect(item!.props.role).toBe('destructive');
  });
});

describe('DateRow on iOS', () => {
  type Modifier = { $type: string; label?: string; style?: string };
  const modifiers = (node: { props: { modifiers?: Modifier[] } }) => node.props.modifiers ?? [];
  // Icon-only: named by its accessibility label.
  const clearButton = (label = 'Remove') =>
    screen.container.queryAll(
      (node) =>
        !!node.props.onButtonPress &&
        modifiers(node).some((m) => m.$type === 'accessibilityLabel' && m.label === label),
    );
  /** The open calendars, by the row they belong to, with their style. */
  const calendars = () =>
    new Map(
      screen.container
        .queryAll((node) => modifiers(node).some((m) => m.$type === 'datePickerStyle'))
        .map((node) => [
          modifiers(node).find((m) => m.$type === 'accessibilityLabel')!.label,
          modifiers(node).find((m) => m.$type === 'datePickerStyle')!.style,
        ]),
    );
  const pressRow = (title: string) => act(() => fireEvent(swiftButton(title), 'buttonPress'));

  function Dates({
    start = null,
    end = null,
    endFrom,
    onEnd,
  }: {
    start?: Date | null;
    end?: Date | null;
    endFrom?: Date;
    onEnd?: (date: Date) => void;
  }) {
    const [a, setA] = useState(start);
    const [b, setB] = useState(end);
    return (
      // Rebuilt when the end date comes or goes, as a section is when its footer does.
      <Fragment key={b ? 'with end' : 'without end'}>
        <DateRow
          title="Start date"
          value={a}
          onChange={setA}
          onClear={() => setA(null)}
          clearLabel="Remove"
        />
        <DateRow
          title="End date"
          value={b}
          minimumDate={endFrom}
          placeholder="Not set"
          onChange={(date) => {
            onEnd?.(date);
            setB(date);
          }}
          onClear={() => setB(null)}
          clearLabel="Remove end"
        />
      </Fragment>
    );
  }

  it('should open the calendar in the list under its row, never as a popover over the rows below', async () => {
    await render(<Dates start={new Date(2027, 0, 16)} />);
    expect(calendars().size).toBe(0);

    await pressRow('Start date');
    expect(calendars()).toEqual(new Map([['Start date', 'graphical']]));

    await pressRow('Start date');
    expect(calendars().size).toBe(0);
  });

  it('should set the earliest allowed day on an unset row and open its calendar in one tap', async () => {
    const onEnd = jest.fn();
    const from = new Date(2027, 0, 16);
    await render(<Dates start={from} endFrom={from} onEnd={onEnd} />);

    await pressRow('End date');

    expect(onEnd).toHaveBeenCalledWith(from);
    expect(calendars()).toEqual(new Map([['End date', 'graphical']]));
  });

  it('should keep one calendar open at a time', async () => {
    await render(<Dates start={new Date(2027, 0, 16)} end={new Date(2027, 0, 17)} />);

    await pressRow('Start date');
    await pressRow('End date');

    expect([...calendars().keys()]).toEqual(['End date']);
  });

  it('should clear a set date with a button in sight, closing its calendar', async () => {
    await render(<Dates start={new Date(2027, 0, 16)} end={new Date(2027, 0, 17)} />);
    await pressRow('End date');

    const [clear] = clearButton('Remove end');
    await act(() => fireEvent(clear!, 'buttonPress'));

    expect(calendars().size).toBe(0);
    expect(clearButton('Remove end')).toHaveLength(0);
    // A destructive role would take the row out before the form drops the rows after it.
    expect(clear!.props.role).toBeUndefined();
  });

  it('should not come back with a calendar left open when its form closed', async () => {
    const view = await render(<Dates start={new Date(2027, 0, 16)} />);
    await pressRow('Start date');

    await view.unmount();
    await render(<Dates start={new Date(2027, 0, 16)} />);

    expect(calendars().size).toBe(0);
  });

  it('should turn a wheel for a time', async () => {
    await render(
      <DateRow mode="time" title="Start time" value={new Date()} onChange={jest.fn()} />,
    );

    await pressRow('Start time');

    expect(calendars()).toEqual(new Map([['Start time', 'wheel']]));
  });

  it.each([
    ['no date set', null, jest.fn()],
    ['a date that cannot be cleared', new Date(2027, 0, 16), undefined],
  ])('should offer no clear button with %s', async (_, value, onClear) => {
    await render(
      <DateRow
        title="Start date"
        value={value}
        onChange={jest.fn()}
        onClear={onClear}
        clearLabel="Remove"
      />,
    );

    expect(clearButton()).toHaveLength(0);
  });
});

describe('StepperRow on iOS', () => {
  it('should count tenths in whole steps, as the system stepper only steps whole numbers', async () => {
    const onChange = jest.fn();
    await render(
      <StepperRow title="Tempo" value={1} min={0.5} max={1.5} step={0.1} onChange={onChange} />,
    );

    const [stepper] = screen.container.queryAll((node) => node.props.label === 'Tempo: 1');
    // Whole numbers would make 0.5–1.5 by 0.1 into 0–1 by 0: a pace the profile can't save.
    expect(stepper!.props).toMatchObject({ value: 10, min: 5, max: 15, step: 1 });
    await fireEvent(stepper!, 'valueChange', { nativeEvent: { value: 11 } });
    expect(onChange).toHaveBeenCalledWith(1.1);
  });
});

describe('PickerRow, segmented under its icon and title', () => {
  it('should not pick a greyed part', async () => {
    const onChange = jest.fn();
    await render(
      <PickerRow
        style="segmented"
        title="Gleitschirm"
        icon="paragliding"
        value="down"
        onChange={onChange}
        options={[
          { value: 'up', label: 'Hinauf', disabled: true },
          { value: 'both', label: 'Beides' },
          { value: 'down', label: 'Hinunter' },
        ]}
      />,
    );

    await fireEvent.press(screen.getByRole('radio', { name: 'Hinauf' }));
    expect(onChange).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Beides' }));
    expect(onChange).toHaveBeenCalledWith('both');
  });
});

describe('SliderRow on iOS', () => {
  const slider = () => screen.container.queryAll((n) => n.props.onValueChanged).at(-1)!;
  const shown = () =>
    screen.container.queryAll((n) => n.props.text?.endsWith?.('×')).at(-1)!.props.text;
  const row = (value: number, onChange: (v: number) => Promise<unknown> | void) => (
    <SliderRow
      title="Pace"
      value={value}
      min={0.5}
      max={1.5}
      step={0.1}
      format={(v) => `${v.toFixed(1)}×`}
      minIcon="snail"
      maxIcon="cruelty_free"
      onChange={onChange}
    />
  );
  const drag = async (to: number) => {
    await fireEvent(slider(), 'editingChanged', { nativeEvent: { isEditing: true } });
    await fireEvent(slider(), 'valueChanged', { nativeEvent: { value: to, eventCount: 1 } });
    await fireEvent(slider(), 'editingChanged', { nativeEvent: { isEditing: false } });
  };

  it('should keep the new value once let go until the save is done, never the old one between', async () => {
    let saved!: () => void;
    const onChange = jest.fn(() => new Promise<void>((resolve) => (saved = resolve)));
    const view = await render(row(1, onChange));

    await drag(1.3);
    expect(onChange).toHaveBeenCalledWith(1.3);
    expect(shown()).toBe('1.3×'); // the store still says 1.0 until the server answers

    await view.rerender(row(1.3, onChange)); // the store has it
    await act(async () => saved());
    expect(shown()).toBe('1.3×');
    expect(slider().props.value).toBe(1.3);
  });

  it('should show the old value again when the save fails', async () => {
    const view = await render(row(1, () => Promise.reject(new Error('offline'))));

    await drag(0.7);
    await act(async () => {});
    await view.rerender(row(1, () => {}));

    expect(shown()).toBe('1.0×');
  });

  // #88 follow-up, round 6 (F-G1-nie-slider-touch): a tap on the thumb sends only the end of
  // editing; it saved the draft of an earlier drag over a value set since (never became 12.5 mm).
  it('should save nothing on a tap, an end of editing without a move', async () => {
    const onChange = jest.fn();
    const view = await render(row(1, onChange));
    await drag(1.3);
    await view.rerender(row(1.3, onChange));
    await view.rerender(row(0.8, onChange)); // typed, or set to never, since

    await fireEvent(slider(), 'editingChanged', { nativeEvent: { isEditing: false } });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(shown()).toBe('0.8×');
  });

  // #88 follow-up, round 3 (F-G6-tempo-not-saved): iOS 26 sends no end of editing for a drag
  // that starts on the track, so the pace showed 1.2× and was 1.0× again at the next launch.
  describe('with a clock', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('should save a drag that never says it ended once its values rest, and only once', async () => {
      const onChange = jest.fn();
      await render(row(1, onChange));

      await fireEvent(slider(), 'editingChanged', { nativeEvent: { isEditing: true } });
      await fireEvent(slider(), 'valueChanged', { nativeEvent: { value: 1.1, eventCount: 1 } });
      await act(async () => jest.advanceTimersByTime(500));
      await fireEvent(slider(), 'valueChanged', { nativeEvent: { value: 1.2, eventCount: 2 } });
      await act(async () => jest.advanceTimersByTime(500));
      expect(onChange).not.toHaveBeenCalled(); // still moving

      await act(async () => jest.advanceTimersByTime(500));
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith(1.2);
    });

    it('should not save a let-go drag a second time when its values come to rest', async () => {
      const onChange = jest.fn();
      await render(row(1, onChange));

      await drag(1.3);
      await act(async () => jest.advanceTimersByTime(2000));

      expect(onChange).toHaveBeenCalledTimes(1);
    });
  });
});
