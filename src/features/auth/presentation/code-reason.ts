/**
 * What an emailed code is for, so the code screen can say it (#79): sign in, confirm a new
 * account, or a new password. Shared by the app's screen and the web's page.
 */
export type CodeReason = 'sign-in' | 'sign-up' | 'reset';

/** The `reason` of `/auth/verify-otp?reason=…`; an unknown or missing one reads as a sign-in. */
export const codeReason = (value: unknown): CodeReason =>
  value === 'sign-up' || value === 'reset' ? value : 'sign-in';

/** Each way to the code titled as its own. */
export const CODE_TITLE = {
  'sign-in': 'auth.verifyOtp.title',
  'sign-up': 'auth.verifyOtp.titleSignUp',
  reset: 'auth.verifyOtp.titleReset',
} as const;

/** What follows the code. */
export const CODE_NEXT = {
  'sign-in': 'auth.verifyOtp.nextSignIn',
  'sign-up': 'auth.verifyOtp.nextSignUp',
  reset: 'auth.verifyOtp.nextReset',
} as const;
