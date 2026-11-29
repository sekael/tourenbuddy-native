import { createContext, useCallback, useEffect, useRef } from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  ScrollView,
  TextInput,
  type ScrollViewInstance,
  type ScrollViewProps,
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
 * field's keyboard, the strong-password bar) and as the focus moves. Android resizes the window
 * and scrolls the focused field into view itself. Full-screen forms only: iOS lifts a form sheet
 * above the keyboard itself, and scrolling on top of that cut the field off under the title.
 */
export function FormScrollView({ children, onScroll, ...props }: ScrollViewProps) {
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  /** Where the keyboard begins on screen, while it's up. */
  const keyboardTop = useRef<number | null>(null);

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
        const hidden = scrollTop + y + height - offset.current + ROOM - top;
        if (hidden > 0) view.scrollTo({ y: offset.current + hidden, animated: true });
      });
    });
  }, []);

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
    >
      <FieldFocus value={reveal}>{children}</FieldFocus>
    </ScrollView>
  );
}
