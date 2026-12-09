import { AuthApiError } from '@supabase/supabase-js';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { router } from 'expo-router';

import '@/core/i18n';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import { SignInPage, SignUpPage, StartPage } from '@/features/auth/presentation/web/home-page.web';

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
  it('should point a wrong password at "Forgot password?", keeping the address', async () => {
    supabase.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'),
    });
    render(<SignInPage />);

    await signInWith('anna@example.com', 'wrong-one');

    expect(screen.getByRole('alert').textContent).toContain('“Forgot password?”');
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
      fireEvent.click(screen.getByRole('button', { name: 'Get a code by email' })),
    );

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/auth/verify-otp',
      params: { email: 'anna@example.com', reason: 'sign-in' },
    });
  });

  it('should ask for the address before sending a code for a forgotten password', async () => {
    render(<SignInPage />);

    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' })),
    );

    expect(screen.getByRole('alert').textContent).toMatch(/email address above first/);
    expect(supabase.auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it('should send a code for a forgotten password and say so on the code page', async () => {
    render(<SignInPage />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'anna@example.com' },
    });

    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' })),
    );

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/auth/verify-otp',
      params: { email: 'anna@example.com', reason: 'reset' },
    });
  });

  // The product name is the start page's alone, and Sign in has no way to Create account
  // (owner, 2026-12-09): back is the two doors, the address goes along.
  it('should carry the address to Create account, with a × to clear it', async () => {
    const { unmount } = render(<SignInPage />);
    expect(screen.queryByText('TourenBuddy')).toBeNull();
    expect(screen.queryByText(/create one/i)).toBeNull();
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'anna@example.com' },
    });
    unmount();

    render(<SignUpPage />);
    const email = screen.getByLabelText('Email address') as HTMLInputElement;
    expect(email.value).toBe('anna@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Clear text' }));

    expect(email.value).toBe('');
    expect(screen.queryByRole('button', { name: 'Clear text' })).toBeNull();
    expect(useAuthStore.getState().typedEmail).toBe('');
  });

  it('should show the product name on the start page', () => {
    render(<StartPage />);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('TourenBuddy');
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

  it('should tick off the password rules while typing', () => {
    render(<SignUpPage />);
    const rule = (name: RegExp) => screen.getByText(name).closest('li')?.textContent;
    expect(rule(/At least \d+ characters/)).toMatch(/: missing$/);

    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'abcDEF' } });

    expect(rule(/upper- and lowercase/i)).toMatch(/: done$/);
    expect(rule(/At least \d+ characters/)).toMatch(/: missing$/);
  });

  it('should create an account without a password, whatever the password field holds', async () => {
    render(<SignUpPage />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'anna@example.com' },
    });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'short' } });

    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Create without a password' })),
    );

    expect(supabase.auth.signInWithOtp).toHaveBeenCalled();
    expect(useAuthStore.getState().pendingPassword).toBeUndefined();
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/auth/verify-otp',
      params: { email: 'anna@example.com', reason: 'sign-up' },
    });
  });
});
