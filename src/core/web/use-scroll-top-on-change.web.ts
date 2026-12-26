import { useLayoutEffect, useRef } from 'react';

/**
 * Back to the top of every scroller around the returned ref's element when `view` changes. A
 * sheet that swaps its content in place (details → editor) kept the scroll position of what it
 * showed before: reached from a button at the end of the details, the editor opened mid-form
 * (#100). Put the ref on any element inside the sheet.
 */
export function useScrollTopOnChange<T extends Element>(view: unknown) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    for (let node = ref.current?.parentElement; node; node = node.parentElement) node.scrollTop = 0;
  }, [view]);
  return ref;
}
