import { fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import { sessionUser } from '@/core/auth/session-user';
import { handOver, resetDrafts, storeOpenDrafts, takeKeptDraft } from '@/core/drafts/drafts';
import { ContactForm } from '@/features/contacts/presentation/web/contact-form.web';

// A new contact across a reload (#40): kept as typed, brought back with a way to drop it.
beforeEach(() => {
  resetDrafts();
  sessionUser.setState({ id: 'anna' });
});

const form = (onCancel = jest.fn()) =>
  render(<ContactForm onSubmit={jest.fn()} onCancel={onCancel} />);

describe('ContactForm (web) across a reload', () => {
  it('should keep what was typed when the page goes, and nothing for an untouched form', () => {
    const { unmount } = form();
    storeOpenDrafts();
    expect(takeKeptDraft('anna')).toBeNull();

    fireEvent.change(screen.getByLabelText(/First name/), { target: { value: 'Lena' } });
    storeOpenDrafts();

    expect(takeKeptDraft('anna')?.value).toMatchObject({ firstName: 'Lena' });
    unmount();
  });

  it('should open with the kept values and drop them on Discard', () => {
    const onCancel = jest.fn();
    handOver({
      kind: 'contact-new',
      userId: 'anna',
      savedAt: 0,
      value: {
        firstName: 'Lena',
        lastName: 'Berg',
        displayName: '',
        phoneRows: [{ id: 'p1', value: '079 000 11 22', label: '', isPrimary: true, error: null }],
      },
    });
    form(onCancel);

    expect((screen.getByLabelText(/First name/) as HTMLInputElement).value).toBe('Lena');
    expect(screen.getByText('Unsaved changes restored')).toBeTruthy();
    fireEvent.click(screen.getByText('Discard changes'));
    expect(onCancel).toHaveBeenCalled();
  });

  it('should name each primary star by its state, not only by its icon', () => {
    handOver({
      kind: 'contact-new',
      userId: 'anna',
      savedAt: 0,
      value: {
        firstName: 'Lena',
        lastName: 'Berg',
        displayName: '',
        phoneRows: [
          { id: 'p1', value: '079 000 11 22', label: '', isPrimary: true, error: null },
          { id: 'p2', value: '078 111 22 33', label: '', isPrimary: false, error: null },
        ],
      },
    });
    form(jest.fn());

    expect(screen.getByRole('button', { name: 'Primary phone' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Set as primary' })).toBeTruthy();
  });

  it('should drop its kept copy once it closes', () => {
    const { unmount } = form();
    fireEvent.change(screen.getByLabelText(/First name/), { target: { value: 'Lena' } });
    storeOpenDrafts();
    unmount(); // saved or cancelled

    expect(takeKeptDraft('anna')).toBeNull();
  });
});
