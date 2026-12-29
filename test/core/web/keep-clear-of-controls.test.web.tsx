import { controlTopBelow, keepClearOfControls } from '@/core/web/keep-clear-of-controls.web';

// jsdom lays nothing out: the message's box follows the `bottom` the function sets, and the
// screen under it is a list of boxes, topmost first.
const WINDOW = 800;
const REST = { top: 700, bottom: 740 };

function box(top: number, bottom: number) {
  return { top, bottom, left: 20, right: 370, width: 350, height: bottom - top } as DOMRect;
}

function message() {
  const element = document.createElement('div');
  document.body.append(element);
  element.getBoundingClientRect = () => {
    const lift = Number(/\+ (\d+)px/.exec(element.style.bottom)?.[1] ?? 0);
    return box(REST.top - lift, REST.bottom - lift);
  };
  return element;
}

function screen(parts: { tag: string; top: number; bottom: number }[]) {
  const nodes = parts.map(({ tag, top, bottom }) => {
    const node = document.createElement(tag);
    node.getBoundingClientRect = () => box(top, bottom);
    document.body.append(node);
    return { node, top, bottom };
  });
  document.elementsFromPoint = (_x: number, y: number) =>
    nodes.filter((n) => y >= n.top && y <= n.bottom).map((n) => n.node);
}

describe('keepClearOfControls', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    Object.defineProperty(window, 'innerHeight', { value: WINDOW, configurable: true });
  });
  afterEach(() => {
    jest.useRealTimers();
    document.body.replaceChildren();
  });

  it('should rise above a button it would lie on', () => {
    screen([{ tag: 'button', top: 690, bottom: 742 }]);
    const element = message();

    keepClearOfControls(element);

    // Its bottom edge clears the button's top (690) by the gap.
    expect(element.getBoundingClientRect().bottom).toBeLessThan(690);
    expect(element.style.bottom).toContain('var(--float-bottom)');
  });

  it('should stay where it is over text', () => {
    screen([{ tag: 'p', top: 600, bottom: 800 }]);
    const element = message();

    keepClearOfControls(element);

    expect(element.style.bottom).toBe('');
  });

  it('should rise again when the screen under it settled with a button there', () => {
    screen([{ tag: 'p', top: 600, bottom: 800 }]);
    const element = message();
    keepClearOfControls(element);

    // A sheet's footer arrives after the message.
    screen([{ tag: 'button', top: 700, bottom: 760 }]);
    jest.advanceTimersByTime(400);

    expect(element.getBoundingClientRect().bottom).toBeLessThan(700);
  });

  it('should keep its gap to a button that moved up to its edge (#100)', () => {
    screen([{ tag: 'p', top: 600, bottom: 800 }]);
    const element = message();
    keepClearOfControls(element);

    // The button settles one pixel under the message's bottom edge (740).
    screen([{ tag: 'button', top: 739, bottom: 790 }]);
    jest.advanceTimersByTime(400);

    expect(element.getBoundingClientRect().bottom).toBeLessThanOrEqual(739 - 12);
  });

  it('should stay where it is with a button right below its gap', () => {
    screen([{ tag: 'button', top: 756, bottom: 800 }]);
    const element = message();

    keepClearOfControls(element);

    expect(element.style.bottom).toBe('');
  });

  it('should keep its place on a screen that is controls all over', () => {
    // A list of rows, each a button, from top to bottom.
    screen(
      Array.from({ length: 16 }, (_, i) => ({ tag: 'button', top: i * 50, bottom: i * 50 + 50 })),
    );
    const element = message();

    keepClearOfControls(element);

    expect(element.style.bottom).toBe('');
  });

  it('should leave a message alone that is gone before the second look', () => {
    screen([{ tag: 'p', top: 600, bottom: 800 }]);
    const element = message();
    keepClearOfControls(element);
    element.remove();
    screen([{ tag: 'button', top: 700, bottom: 760 }]);

    jest.advanceTimersByTime(400);

    expect(element.style.bottom).toBe('');
  });
});

describe('controlTopBelow', () => {
  // The map: 390 wide, 844 high. A list opened on it stands in the columns 45 to 345.
  const MAP = { top: 0, bottom: 844, left: 0, right: 390, width: 390, height: 844 } as DOMRect;

  function place(
    tag: string,
    left: number,
    top: number,
    width = 52,
    height = 52,
    into = document.body,
  ) {
    const node = document.createElement(tag);
    node.getBoundingClientRect = () =>
      ({ top, bottom: top + height, left, right: left + width, width, height }) as DOMRect;
    into.append(node);
    return node;
  }

  afterEach(() => document.body.replaceChildren());

  it('should name the highest button under the list, not one beside it', () => {
    const list = place('div', 45, 236, 300, 488);
    place('button', 322, 628); // "My location": its left edge stands in the list's columns
    place('button', 104, 692, 182); // the control row
    place('button', 350, 500); // beside the list

    expect(controlTopBelow(list, MAP, 45, 345)).toBe(628);
  });

  it("should pass over the list's own buttons, a marker on the map and what is not a control", () => {
    const list = place('div', 45, 436, 300, 200);
    place('button', 300, 440, 32, 32, list); // its close button
    const marker = place('div', 100, 600);
    marker.className = 'maplibregl-marker';
    place('button', 0, 0, 52, 52, marker).getBoundingClientRect = () =>
      ({ top: 600, bottom: 652, left: 100, right: 152, width: 52, height: 52 }) as DOMRect;
    place('p', 60, 700, 200);

    expect(controlTopBelow(list, MAP, 45, 345)).toBeNull();
  });

  it('should pass over a button in the upper half, one that is not shown and one without a box', () => {
    const list = place('div', 45, 100, 300, 200);
    place('button', 60, 20); // upper half: the list opens below it
    place('button', 60, 700).checkVisibility = () => false;
    place('button', 60, 720, 0, 0);

    expect(controlTopBelow(list, MAP, 45, 345)).toBeNull();
  });
});
