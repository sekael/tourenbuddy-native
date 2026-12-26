import { fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import { FormAlert } from '@/core/web/form-alert.web';

describe('FormAlert', () => {
  it('should render nothing without a message', () => {
    const { container } = render(<FormAlert message={null} onDismiss={jest.fn()} />);

    expect(container.childElementCount).toBe(0);
  });

  it('should sit in the flow of the form that shows it, not float over its buttons', () => {
    // A floating message lay on "Cancel" at 200 % text size (#100).
    const { container } = render(
      <form>
        <FormAlert message="Couldn't save. Try again." onDismiss={jest.fn()} />
        <button type="submit">Save</button>
      </form>,
    );

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain("Couldn't save. Try again.");
    expect(container.querySelector('form')?.firstElementChild).toBe(alert);
  });

  it('should scroll into view as it appears, and again for the next failure', () => {
    const scrollIntoView = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const { rerender } = render(<FormAlert message={null} onDismiss={jest.fn()} />);
    expect(scrollIntoView).not.toHaveBeenCalled();

    rerender(<FormAlert message="Couldn't save. Try again." onDismiss={jest.fn()} />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    // Sent again: the form clears the message, the second refusal brings it back.
    rerender(<FormAlert message={null} onDismiss={jest.fn()} />);
    rerender(<FormAlert message="Couldn't save. Try again." onDismiss={jest.fn()} />);
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it('should close from its named button and submit nothing', () => {
    const onDismiss = jest.fn();
    const onSubmit = jest.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <FormAlert message="Couldn't save. Try again." onDismiss={onDismiss} />
      </form>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
