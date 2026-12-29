import { render } from '@testing-library/react';

import { useScrollTopOnChange } from '@/core/web/use-scroll-top-on-change.web';

function Sheet({ view }: { view: string }) {
  const top = useScrollTopOnChange<HTMLSpanElement>(view);
  return (
    <div data-testid="drawer">
      <div data-testid="content">
        <span ref={top} hidden />
        {view}
      </div>
    </div>
  );
}

describe('useScrollTopOnChange', () => {
  it('should bring every scroller around it back to the top when the view changes', () => {
    // At 200 % the whole drawer scrolls, on a desktop its content: both kept the position of the
    // details, so the editor opened mid-form (#100).
    const { getByTestId, rerender } = render(<Sheet view="view" />);
    getByTestId('drawer').scrollTop = 708;
    getByTestId('content').scrollTop = 120;

    rerender(<Sheet view="edit" />);

    expect(getByTestId('drawer').scrollTop).toBe(0);
    expect(getByTestId('content').scrollTop).toBe(0);
  });

  it('should leave the scroll position alone while the view stays', () => {
    const { getByTestId, rerender } = render(<Sheet view="view" />);
    getByTestId('drawer').scrollTop = 300;

    rerender(<Sheet view="view" />);

    expect(getByTestId('drawer').scrollTop).toBe(300);
  });
});
