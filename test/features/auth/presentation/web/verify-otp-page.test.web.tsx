import { AuthApiError } from '@supabase/supabase-js';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useLocalSearchParams } from 'expo-router';

import '@/core/i18n';
import { takeLink } from '@/core/links/resolve';
import { useAuthStore } from '@/features/auth/presentation/stores/auth-store';
import { VerifyOtpPage } from '@/features/auth/presentation/web/verify-otp-page.web';

import { resetAuth } from '../../../../support/auth';
import { supabase } from '../../../../support/fake-supabase';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => false },
  useLocalSearchParams: jest.fn(),
}));
const params = jest.mocked(useLocalSearchParams);

beforeEach(() => {
  resetAuth();
  takeLink();
});

const typeCode = (code: string) =>
  act(async () =>
    fireEvent.change(screen.getByLabelText('Code from the email'), { target: { value: code } }),
  );

describe('code page (web, #79)', () => {
  it('should say a code for a forgotten password is one, and open the password next', async () => {
    params.mockReturnValue({ email: 'anna@example.com', reason: 'reset' });
    render(<VerifyOtpPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Reset your password');

    await typeCode('123456');

    expect(takeLink()).toBe('/password');
  });

  it('should read an unknown reason as a sign-in and hold no page', async () => {
    params.mockReturnValue({ email: 'anna@example.com', reason: 'admin' });
    render(<VerifyOtpPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sign in with a code');

    await typeCode('123456');

    expect(takeLink()).toBeNull();
  });

  it("should explain a wrong code in the app's words, and keep its digits to check", async () => {
    supabase.auth.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: new AuthApiError('Token has expired or is invalid', 403, 'otp_expired'),
    });
    params.mockReturnValue({ email: 'anna@example.com', reason: 'reset' });
    render(<VerifyOtpPage />);

    await typeCode('654321');

    expect(screen.getByRole('alert').textContent).toMatch(/wrong or has expired/);
    expect((screen.getByLabelText('Code from the email') as HTMLInputElement).value).toBe('654321');
    expect(takeLink()).toBeNull();
  });

  it('should submit a corrected code, but not the same wrong one again on retyping', async () => {
    const rejected = () => ({
      data: { session: null },
      error: new AuthApiError('Token has expired or is invalid', 403, 'otp_expired'),
    });
    supabase.auth.verifyOtp.mockResolvedValueOnce(rejected()).mockResolvedValueOnce(rejected());
    params.mockReturnValue({ email: 'anna@example.com', reason: 'reset' });
    render(<VerifyOtpPage />);

    await typeCode('654321');
    await typeCode('65432');
    await typeCode('654321');
    expect(supabase.auth.verifyOtp).toHaveBeenCalledTimes(1);

    await typeCode('654322');
    expect(supabase.auth.verifyOtp).toHaveBeenCalledTimes(2);
  });

  it('should keep its busy label after a verified code, until the page is left', async () => {
    params.mockReturnValue({ email: 'anna@example.com', reason: 'sign-in' });
    render(<VerifyOtpPage />);

    await typeCode('123456');

    // Signed in: the root layout takes the page away; here it stays, and must not flash back.
    expect(screen.getByRole('button', { name: 'Sending…' }).hasAttribute('disabled')).toBe(true);
  });
});

describe('code page resend (web)', () => {
  it('should not claim a code was sent on a reloaded page, and leave Resend open', async () => {
    params.mockReturnValue({ email: 'erin@example.com', reason: 'sign-in' });
    render(<VerifyOtpPage />);

    expect(screen.getByText(/Your 6-digit code goes to/)).toBeTruthy();
    expect(screen.queryByText(/We sent a 6-digit code/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Resend code' }).hasAttribute('disabled')).toBe(
      false,
    );
  });

  it("should keep this session's cooldown when the page opens after a send", async () => {
    await act(async () => useAuthStore.getState().sendEmailOtp('fay@example.com'));
    params.mockReturnValue({ email: 'fay@example.com', reason: 'sign-in' });
    render(<VerifyOtpPage />);

    expect(screen.getByText(/We sent a 6-digit code to/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Resend in \d+s/ }).hasAttribute('disabled')).toBe(
      true,
    );
  });

  it('should drop the resend notice when a wrong code shows its error', async () => {
    supabase.auth.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: new AuthApiError('Token has expired or is invalid', 403, 'otp_expired'),
    });
    params.mockReturnValue({ email: 'gus@example.com', reason: 'sign-in' });
    render(<VerifyOtpPage />);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Resend code' })));
    expect(screen.getByRole('status').textContent).toMatch(/Code resent/);

    await typeCode('654321');

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
