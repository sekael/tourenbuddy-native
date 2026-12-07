import {
  createContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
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

import { space } from '@/core/theme/tokens';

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
 * the keyboard no longer resizes the window: the scroll view ends at the keyboard's top instead (its
 * height above the navigation bar, which the full-screen form already keeps clear of), and the
 * focused field scrolls into view the same way. Full-screen forms only: iOS lifts a form sheet
 * above the keyboard itself, and scrolling on top of that cut the field off under the title.
 */
export function FormScrollView({
  children,
  onScroll,
  endRef,
  ...props
}: ScrollViewProps & {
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
  /** Android: how far the keyboard reaches above the navigation bar. */
  const [lift, setLift] = useState(0);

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
          // Up to the form's end, but never so far that the field's top leaves the view.
          const fieldInView = y - offset.current - ROOM;
          scrollBy(Math.max(hidden(y + height), Math.min(hidden(endY + endHeight), fieldInView)));
        });
      });
    });
  }, [endRef]);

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
    const shown = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) =>
      setLift(endCoordinates.height),
    );
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTop.current = null;
      setLift(0);
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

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
      onLayout={(event) => {
        props.onLayout?.(event);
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
