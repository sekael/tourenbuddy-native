import { fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import { DeleteAccountDialog } from '@/features/user/presentation/web/delete-account-dialog.web';

// The phone-width bottom sheet measures itself; jsdom has no ResizeObserver.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;

const confirmButton = () => screen.getByTestId('delete-account-confirm') as HTMLButtonElement;

describe('DeleteAccountDialog (#89)', () => {
  it('should keep the delete button shut until the phrase is typed', () => {
    const onConfirm = jest.fn();
    render(
      <DeleteAccountDialog
        deleting={false}
        error={null}
        onConfirm={onConfirm}
        onCancel={() => {}}
      />,
    );
    const button = confirmButton();
    const field = screen.getByLabelText('Type DELETE to confirm');

    expect(button.disabled).toBe(true);
    fireEvent.change(field, { target: { value: 'DELET' } });
    expect(button.disabled).toBe(true);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: 'delete' } });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('should take no second confirmation while deleting', () => {
    const onConfirm = jest.fn();
    render(<DeleteAccountDialog deleting error={null} onConfirm={onConfirm} onCancel={() => {}} />);

    fireEvent.keyDown(screen.getByLabelText('Type DELETE to confirm'), { key: 'Enter' });

    expect(confirmButton().disabled).toBe(true);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
