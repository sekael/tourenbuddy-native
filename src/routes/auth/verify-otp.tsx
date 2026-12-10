import { Redirect, useLocalSearchParams } from 'expo-router';

import { codeReason } from '@/features/auth/presentation/code-reason';
import { VerifyOtpScreen } from '@/features/auth/presentation/verify-otp-screen';

/**
 * `/auth/verify-otp?email=…&reason=…`; without an email (a stale link, a reload) back to the first
 * step. An unknown reason reads as a sign-in.
 */
export default function VerifyOtpRoute() {
  const { email, reason } = useLocalSearchParams<{ email?: string; reason?: string }>();
  return email ? (
    <VerifyOtpScreen email={email} reason={codeReason(reason)} />
  ) : (
    <Redirect href="/auth" />
  );
}
