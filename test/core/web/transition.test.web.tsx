import { render, screen } from '@testing-library/react';

import { Transition } from '@/core/web/transition.web';

const view = (name: string) => <div key={name}>{name}</div>;

describe('Transition', () => {
  it('should keep the old child until it has left (out-in), by default', () => {
    const { rerender } = render(<Transition name="view">{view('form')}</Transition>);

    rerender(<Transition name="view">{view('list')}</Transition>);

    expect(screen.queryByText('form')).toBeTruthy();
    expect(screen.queryByText('list')).toBeNull();
  });

  it('should replace the old child in the same render with `swap`', () => {
    // The sheet's title follows the same state: out-in, the list's title stood over the form
    // that was still leaving (#100).
    const { rerender } = render(
      <Transition name="view" swap>
        {view('form')}
      </Transition>,
    );

    rerender(
      <Transition name="view" swap>
        {view('list')}
      </Transition>,
    );

    expect(screen.queryByText('form')).toBeNull();
    expect(screen.queryByText('list')).toBeTruthy();
  });

  it('should still let the last child leave with `swap` when nothing replaces it', () => {
    const { rerender } = render(
      <Transition name="view" swap>
        {view('form')}
      </Transition>,
    );

    rerender(
      <Transition name="view" swap>
        {null}
      </Transition>,
    );

    expect(screen.queryByText('form')).toBeTruthy();
  });
});
