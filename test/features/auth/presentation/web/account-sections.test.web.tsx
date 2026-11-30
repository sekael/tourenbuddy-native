import { AuthApiError } from '@supabase/supabase-js';
import { act, fireEvent, render, screen } from '@testing-library/react';

import '@/core/i18n';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import { PasswordSection } from '@/features/auth/presentation/web/account-sections.web';

import { resetAuth, signIn } from '../../../../support/auth';
import { supabase } from '../../../../support/fake-supabase';

const STRONG = 'Qa-Review-2026!';

async function save(password: string) {
  fireEvent.change(screen.getByTestId('password-new'), { target: { value: password } });
  await act(async () => fireEvent.click(screen.getByTestId('password-save')));
}

beforeEach(() => {
  resetAuth();
  signIn();
  useAuthStore.setState({ user: { id: 'u1', email: 'anna@example.com' } as never });
});

describe('Set password in Profile (web, polish-web)', () => {
  it('should ask for an email code first when the sign-in is not recent', async () => {
    useAuthStore.setState({ provenAt: undefined });
    const onDone = jest.fn();
    render(<PasswordSection onDone={onDone} />);

    await save(STRONG);

    expect(supabase.auth.signInWithOtp).toHaveBeenCalled();
    expect(supabase.auth.updateUser).not.toHaveBeenCalled();
    expect(screen.getByTestId('password-code')).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('should return to Profile when the password already is that one', async () => {
    useAuthStore.setState({ provenAt: Date.now() });
    supabase.auth.updateUser.mockResolvedValueOnce({
      data: {},
      error: new AuthApiError('New password should be different', 422, 'same_password'),
    });
    const onDone = jest.fn();
    render(<PasswordSection onDone={onDone} />);

    await save(STRONG);

    expect(onDone).toHaveBeenCalledWith('That’s already your password. Nothing changed.');
  });

  it('should keep a weak password from the server and say why', async () => {
    useAuthStore.setState({ provenAt: Date.now() });
    const onDone = jest.fn();
    render(<PasswordSection onDone={onDone} />);

    await save('short');

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(supabase.auth.updateUser).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });
});
