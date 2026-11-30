import { AuthApiError } from '@supabase/supabase-js';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { router } from 'expo-router';

import '@/core/i18n';
import { SignInPage, SignUpPage } from '@/features/auth/presentation/web/home-page.web';

import { resetAuth } from '../../../../support/auth';
import { supabase } from '../../../../support/fake-supabase';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => false },
}));

beforeEach(() => resetAuth());

async function signInWith(email: string, password: string) {
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sign in' })));
}

describe('sign-in pages (web, polish-web)', () => {
  it('should point a wrong password at the way without one, keeping the address', async () => {
    supabase.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'),
    });
    render(<SignInPage />);

    await signInWith('anna@example.com', 'wrong-one');

    expect(screen.getByRole('alert').textContent).toContain('“Sign in without password”');
    expect((screen.getByLabelText('Email address') as HTMLInputElement).value).toBe(
      'anna@example.com',
    );
    expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'anna@example.com',
      password: 'wrong-one',
    });
  });

  it('should ask for the password before trying, and send no request', async () => {
    render(<SignInPage />);

    await signInWith('anna@example.com', '');

    expect(screen.getByRole('alert').textContent).toBe('Please enter your password');
    expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('should send the code without a password and open the code page', async () => {
    render(<SignInPage />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'anna@example.com' },
    });

    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Sign in without password' })),
    );

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/auth/verify-otp',
      params: { email: 'anna@example.com' },
    });
  });

  it('should show nothing about passkeys away from tourenbuddy.ch', () => {
    render(<SignInPage />);

    expect(screen.queryByText(/passkey/i)).toBeNull();
  });

  it('should refuse a weak password before any code is sent', async () => {
    render(<SignUpPage />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'anna@example.com' },
    });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'short' } });

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create account' })));

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(supabase.auth.signInWithOtp).not.toHaveBeenCalled();
  });
});
