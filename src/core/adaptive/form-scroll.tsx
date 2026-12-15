import {
  createContext,
  use,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentRef,
  type Ref,
  type RefObject,
} from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  ScrollView,
  TextInput,
  type ScrollViewInstance,
  type ScrollViewProps,
  type View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { space } from '@/core/theme/tokens';

export type FormScrollHandle = { reveal: () => void };

/** Called by a `TextField` as it gains focus, so the form around it can bring it into view. */
export const FieldFocus = createContext<(() => void) | null>(null);

/** Room between the focused field and the keyboard. */
const ROOM = space.lg;

/**
 * A form's scroll view. iOS insets it by the keyboard natively, in the keyboard's own animation
 * (`automaticallyAdjustKeyboardInsets`), and scrolls back as the keyboard closes; but React Native
 * then reveals only the caret's line, so a field could end flush with the keyboard or half under
 * it, and a field focused while the keyboard stays up wasn't revealed at all. This scrolls the
 * whole focused field, with some room, above the keyboard as it opens or changes height (a secure
 * field's keyboard, the strong-password bar) and as the focus moves. Android draws edge to edge, so
 * the keyboard no longer resizes the window: the scroll view ends at the keyboard's top instead
 * (measured: a form may stop above the navigation bar or run on under it), and the
 * focused field scrolls into view the same way; a form that opens with the keyboard already up
 * (the code screen after the email's) starts at its top. Full-screen forms only: iOS lifts a form
 * sheet above the keyboard itself, and scrolling on top of that cut the field off under the title.
 * A form taller than the screen (large text) flashes its scroll bar once, the cue that it scrolls.
 */
export function FormScrollView({
  children,
  onScroll,
  endRef,
  startRef,
  ref,
  ...props
}: ScrollViewProps & {
  /** `reveal()`: brings the focused field into view again, for a form whose layout moved. */
  ref?: Ref<FormScrollHandle>;
  /**
   * Where the form begins (its heading): kept in view while the form end is brought up, so the
   * screen never scrolls its heading away for more than the focused field needs.
   */
  startRef?: RefObject<ComponentRef<typeof View> | null>;
  /**
   * Where the form ends (its buttons): shown above the keyboard with the focused field, as far as
   * the field's top stays in view. A number pad has no return key: its form's button must show.
   */
  endRef?: RefObject<ComponentRef<typeof View> | null>;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  /** Where the keyboard begins on screen, while it's up. */
  const keyboardTop = useRef<number | null>(null);
  /** Android: how far the form's end moves up, to where the keyboard begins. */
  const [lift, setLift] = useState(() =>
    Platform.OS === 'android' && Keyboard.isVisible() ? (Keyboard.metrics()?.height ?? 0) : 0,
  );
  const navigationBar = use(SafeAreaInsetsContext)?.bottom ?? 0;
  /** The view's and its content's heights, for the scroll bar's one flash. */
  const sizes = useRef({ view: 0, content: 0, flashed: false });
  const flashIfTaller = () => {
    const { view, content, flashed } = sizes.current;
    if (flashed || !view || content <= view + 1) return;
    sizes.current.flashed = true;
    scroll.current?.flashScrollIndicators();
  };

  const reveal = useCallback(() => {
    const view = scroll.current;
    const content = view?.getInnerViewRef();
    const field = TextInput.State.currentlyFocusedInput();
    const top = keyboardTop.current;
    if (!view || !content || !field || top === null) return;
    // In content coordinates, so the scroll position doesn't matter; fails for a field in another
    // form (the screen below in the stack).
    field.measureLayout(content, (_x, y, _width, height) => {
      view.getNativeScrollRef()?.measureInWindow((_left, scrollTop) => {
        /** How far content ending at `bottom` (content coordinates) is under the keyboard. */
        const hidden = (bottom: number) => scrollTop + bottom - offset.current + ROOM - top;
        const scrollBy = (by: number) => {
          if (by > 0) view.scrollTo({ y: offset.current + by, animated: true });
        };
        const end = endRef?.current;
        if (!end) return scrollBy(hidden(y + height));
        end.measureLayout(content, (_ex, endY, _ew, endHeight) => {
          // Up to the form's end, but never so far that the field's top (or the form's start)
          // leaves the view; the field itself always shows.
          const extra = (startInView: number) => {
            const fieldHidden = hidden(y + height);
            const by = Math.max(
              fieldHidden,
              Math.min(hidden(endY + endHeight), y - offset.current - ROOM, startInView),
            );
            if (by > 0) return scrollBy(by);
            // The start pushed out of view from below (a message appearing under the field moves
            // a form standing at the bottom up): back down, as far as the field stays above the
            // keyboard.
            if (startInView < 0) {
              view.scrollTo({
                y: offset.current + Math.max(startInView, fieldHidden),
                animated: true,
              });
            }
          };
          const start = startRef?.current;
          if (!start) return extra(Infinity);
          start.measureLayout(content, (_sx, startY) => extra(startY - offset.current));
        });
      });
    });
  }, [endRef, startRef]);
  useImperativeHandle(ref, () => ({ reveal }), [reveal]);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const subscription = Keyboard.addListener('keyboardWillChangeFrame', ({ endCoordinates }) => {
      // Closing, the keyboard's frame ends below the screen.
      const open = endCoordinates.screenY < Dimensions.get('screen').height;
      keyboardTop.current = open ? endCoordinates.screenY : null;
      reveal();
    });
    return () => subscription.remove();
  }, [reveal]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    // The keyboard's height counts from the navigation bar up, the bar under it: a form that runs
    // on under the bar (a `Screen`'s list, O-1) ends that much higher than one that stops above it.
    const shown = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) => {
      const top = Dimensions.get('screen').height - navigationBar - endCoordinates.height;
      const view = scroll.current?.getNativeScrollRef();
      if (!view) return setLift(endCoordinates.height);
      view.measureInWindow((_x, y, _width, height) =>
        setLift(Math.max(0, y + height + lift - top)),
      );
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTop.current = null;
      setLift(0);
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [lift, navigationBar]);

  return (
    <ScrollView
      ref={scroll}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      alwaysBounceVertical={false}
      scrollEventThrottle={16}
      onScroll={(event) => {
        offset.current = event.nativeEvent.contentOffset.y;
        onScroll?.(event);
      }}
      {...props}
      style={[props.style, lift ? { marginBottom: lift } : null]}
      onContentSizeChange={(width, height) => {
        props.onContentSizeChange?.(width, height);
        sizes.current.content = height;
        flashIfTaller();
      }}
      onLayout={(event) => {
        props.onLayout?.(event);
        sizes.current.view = event.nativeEvent.layout.height;
        flashIfTaller();
        if (Platform.OS !== 'android' || !lift) return;
        // Shortened to the keyboard: its end is where the keyboard begins.
        scroll.current?.getNativeScrollRef()?.measureInWindow((_x, y, _width, height) => {
          keyboardTop.current = y + height;
          reveal();
        });
      }}
    >
      <FieldFocus value={reveal}>{children}</FieldFocus>
    </ScrollView>
  );
}
