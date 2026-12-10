import { AuthApiError } from '@supabase/supabase-js';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useLocalSearchParams } from 'expo-router';

import '@/core/i18n';
import { takeLink } from '@/core/links/resolve';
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

  it("should explain a wrong code in the app's words, not the server's, and clear it", async () => {
    supabase.auth.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: new AuthApiError('Token has expired or is invalid', 403, 'otp_expired'),
    });
    params.mockReturnValue({ email: 'anna@example.com', reason: 'reset' });
    render(<VerifyOtpPage />);

    await typeCode('654321');

    expect(screen.getByRole('alert').textContent).toMatch(/wrong or has expired/);
    expect((screen.getByLabelText('Code from the email') as HTMLInputElement).value).toBe('');
    expect(takeLink()).toBeNull();
  });
});
