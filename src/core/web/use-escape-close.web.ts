import { useEffect, useState } from 'react';

type Entry = { current: (() => void) | undefined; order: number };

/**
 * The open overlays' closers by when they first rendered, the newest last: Escape closes only the
 * top one. Render order, not effect order: a child's effect runs before its parent's, so a dialog
 * opened inside a sheet would otherwise sit below it.
 */
const stack: Entry[] = [];
let rendered = 0;

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  // A field's own Escape (a search clearing its list) goes first.
  if ((e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable="true"]'))
    return;
  // The newest overlay that takes part (a collapsed one does not).
  const top = stack.findLast((e) => e.current)?.current;
  if (!top) return;
  e.preventDefault();
  top();
}

/**
 * Escape closes this overlay while it is the newest one open (polish-web; the PWA's side drawer
 * already did). `onClose` undefined: the overlay takes no part, as a collapsed one.
 */
export function useEscapeClose(onClose: (() => void) | undefined) {
  const [entry] = useState<Entry>(() => ({ current: onClose, order: ++rendered }));
  entry.current = onClose;
  useEffect(() => {
    if (stack.length === 0) window.addEventListener('keydown', onKeydown);
    stack.push(entry);
    stack.sort((a, b) => a.order - b.order);
    return () => {
      stack.splice(stack.indexOf(entry), 1);
      if (stack.length === 0) window.removeEventListener('keydown', onKeydown);
    };
  }, [entry]);
}
