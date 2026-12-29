import { render, screen } from '@testing-library/react';

import '@/core/i18n';
import { ErrorSnackbar } from '@/core/web/error-snackbar.web';

describe('ErrorSnackbar', () => {
  it('should name its dismiss button, an icon alone naming nothing', () => {
    render(<ErrorSnackbar message="Failed to save" visible onDismiss={jest.fn()} />);

    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('should mount on <body>, outside the page that shows it', () => {
    // A fixed page is its own layer: a snackbar inside it sat under full-screen editors (#100).
    const { container } = render(
      <div style={{ position: 'fixed' }}>
        <ErrorSnackbar message="Failed to save" visible />
      </div>,
    );

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Failed to save');
    expect(container.contains(alert)).toBe(false);
    expect(alert.parentElement).toBe(document.body);
  });

  it('should show nothing while hidden', () => {
    render(<ErrorSnackbar message="Failed to save" visible={false} />);

    expect(screen.queryByRole('alert')).toBeNull();
  });
});
