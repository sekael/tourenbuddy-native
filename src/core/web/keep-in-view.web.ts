/**
 * A `ref` for something that opens in place of what was there (a question with its buttons): it
 * comes into view as it opens and whenever it grows (a warning that arrives after it). In a low
 * window (200 % zoom) such a question opened with its buttons below the edge (#100).
 */
export function keepInView(element: HTMLElement | null) {
  // jsdom has neither.
  if (!element?.scrollIntoView || typeof ResizeObserver === 'undefined') return;
  // Fires once as it starts to observe, then at every change of size.
  const observer = new ResizeObserver(() => element.scrollIntoView({ block: 'nearest' }));
  observer.observe(element);
  return () => observer.disconnect();
}
