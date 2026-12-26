const CONTROLS =
  'button, a[href], input, select, textarea, [role="button"], [role="link"], [role="tab"]';
const MAP_MARKER = '.maplibregl-marker';
/** Room between the message and the control it rose above. */
const GAP = 12;
/** The share of the window a message may rise: past it, the screen is controls all over. */
const MAX_RISE = 0.4;

/**
 * The top edge of the highest control drawn under `element`'s box and the gap below it, or null
 * when it lies on none. The gap counts: a control that moved up to the message's edge after it
 * rose (the map's "My location" settles late) touched it, and no look saw that (#100).
 */
function controlUnder(element: HTMLElement): number | null {
  const box = element.getBoundingClientRect();
  const rows = [box.top + 2, box.top + box.height / 2, box.bottom - 2, box.bottom + GAP - 1];
  let top: number | null = null;
  for (let column = 0; column <= 6; column++) {
    for (const y of rows) {
      const x = box.left + 2 + ((box.width - 4) * column) / 6;
      // What the user would hit at this point if the message were not there.
      const under = document.elementsFromPoint(x, y).find((hit) => !element.contains(hit));
      // A marker on the map is content, as a row's text is: the message may pass over it.
      const control = under?.closest(MAP_MARKER) ? null : under?.closest(CONTROLS);
      if (control) top = Math.min(top ?? Infinity, control.getBoundingClientRect().top);
    }
  }
  return top;
}

/**
 * The top edge of the highest control in the lower half of `within` that stands in the columns
 * `left` to `right` and is not part of `own`, or null. A list opened on the map ends above it:
 * the app's buttons lie over the map, and the list ran under them (#100).
 */
export function controlTopBelow(
  own: Element,
  within: DOMRect,
  left: number,
  right: number,
): number | null {
  let top: number | null = null;
  for (const control of document.querySelectorAll<HTMLElement>(CONTROLS)) {
    if (own.contains(control) || control.closest(MAP_MARKER)) continue;
    // Not every browser of the app's range has `checkVisibility`; without it the box decides.
    if (control.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false)
      continue;
    const box = control.getBoundingClientRect();
    if (!box.width || !box.height || box.right <= left || box.left >= right) continue;
    if (box.top < within.top + within.height / 2 || box.top >= within.bottom) continue;
    top = Math.min(top ?? Infinity, box.top);
  }
  return top;
}

function rise(element: HTMLElement) {
  // jsdom has no `elementsFromPoint`.
  if (!element.isConnected || !document.elementsFromPoint) return;
  let lift = parseFloat(element.dataset.lift ?? '0');
  for (let tries = 0; tries < 8; tries++) {
    const top = controlUnder(element);
    if (top === null) break;
    lift += element.getBoundingClientRect().bottom - top + GAP;
    if (lift > window.innerHeight * MAX_RISE) {
      // A list or a form: every place lies on a control, so the message keeps its own.
      lift = 0;
      element.style.bottom = '';
      break;
    }
    element.style.bottom = `calc(var(--float-bottom) + ${Math.round(lift)}px)`;
  }
  element.dataset.lift = String(lift);
}

/** How often, and for how long, a shown message looks at what is under it. */
const LOOK_MS = 400;
const LOOKS = 15;

/**
 * A `ref` for a floating message (snackbar): it rises above any control it would lie on. Its
 * place above the sheet or the map's control row (`--float-bottom`) still put it on the map's
 * "My location" button and on a page's footer buttons, for as long as it showed (#100). Looked at
 * as it appears and while it shows: the screen under it may arrive after it (a page loading).
 */
export function keepClearOfControls(element: HTMLElement | null) {
  if (!element) return;
  rise(element);
  let looks = 0;
  const timer = setInterval(() => {
    if (!element.isConnected || ++looks > LOOKS) clearInterval(timer);
    else rise(element);
  }, LOOK_MS);
}
