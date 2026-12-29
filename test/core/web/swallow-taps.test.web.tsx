import { render } from '@testing-library/react';

import { swallowTap, useSwallowTapsOnClose } from '@/core/web/swallow-taps.web';

function Page() {
  useSwallowTapsOnClose();
  return <p>page</p>;
}

const tap = (isTrusted: boolean) => ({
  isTrusted,
  stopPropagation: jest.fn(),
  preventDefault: jest.fn(),
});

describe('swallowTaps', () => {
  let listen: jest.SpyInstance;
  let unlisten: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    listen = jest.spyOn(document, 'addEventListener');
    unlisten = jest.spyOn(document, 'removeEventListener');
  });
  afterEach(() => {
    jest.advanceTimersByTime(1000);
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('should stop a tap a finger made and let through a click the app made itself', () => {
    const finger = tap(true);
    const code = tap(false);

    swallowTap(finger);
    swallowTap(code);

    expect(finger.stopPropagation).toHaveBeenCalled();
    expect(finger.preventDefault).toHaveBeenCalled();
    expect(code.stopPropagation).not.toHaveBeenCalled();
  });

  it('should listen before every other handler from the moment a page closes, and only for a moment', () => {
    const page = render(<Page />);
    expect(listen).not.toHaveBeenCalledWith('click', swallowTap, true);

    page.unmount();

    expect(listen).toHaveBeenCalledWith('click', swallowTap, true);
    // A mouse's second click is a double click as well: it zoomed the map behind (#100).
    expect(listen).toHaveBeenCalledWith('dblclick', swallowTap, true);
    expect(unlisten).not.toHaveBeenCalledWith('click', swallowTap, true);
    jest.advanceTimersByTime(350);
    expect(unlisten).toHaveBeenCalledWith('click', swallowTap, true);
    expect(unlisten).toHaveBeenCalledWith('dblclick', swallowTap, true);
  });

  it('should keep swallowing for the whole moment after the second of two pages closing in a row', () => {
    render(<Page />).unmount();
    jest.advanceTimersByTime(200);
    render(<Page />).unmount();

    // 400 ms after the first close, 200 ms after the second: the first close's timer must not
    // have ended the second one's moment.
    jest.advanceTimersByTime(200);
    expect(unlisten).not.toHaveBeenCalledWith('click', swallowTap, true);

    jest.advanceTimersByTime(150);
    expect(unlisten).toHaveBeenCalledWith('click', swallowTap, true);
  });
});
