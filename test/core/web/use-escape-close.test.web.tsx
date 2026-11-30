import { fireEvent, render } from '@testing-library/react';

import { useEscapeClose } from '@/core/web/use-escape-close.web';

function Overlay({ onClose, children }: { onClose?: () => void; children?: React.ReactNode }) {
  useEscapeClose(onClose);
  return <div>{children}</div>;
}

describe('useEscapeClose', () => {
  it('should close only the newest overlay', () => {
    const below = jest.fn();
    const top = jest.fn();
    render(
      <Overlay onClose={below}>
        <Overlay onClose={top} />
      </Overlay>,
    );

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(top).toHaveBeenCalledTimes(1);
    expect(below).not.toHaveBeenCalled();
  });

  it('should leave Escape in a field to the field (a search clearing itself)', () => {
    const onClose = jest.fn();
    const { container } = render(
      <Overlay onClose={onClose}>
        <input />
      </Overlay>,
    );

    fireEvent.keyDown(container.querySelector('input')!, { key: 'Escape' });

    expect(onClose).not.toHaveBeenCalled();
  });

  it('should close the one below once the top one is gone', () => {
    const below = jest.fn();
    const { rerender } = render(
      <Overlay onClose={below}>
        <Overlay onClose={jest.fn()} />
      </Overlay>,
    );
    rerender(<Overlay onClose={below} />);

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(below).toHaveBeenCalledTimes(1);
  });

  it('should pass over a newer overlay that takes no part (a place panel inside a sheet host)', () => {
    const below = jest.fn();
    render(
      <Overlay onClose={below}>
        <Overlay />
      </Overlay>,
    );

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(below).toHaveBeenCalledTimes(1);
  });
});
