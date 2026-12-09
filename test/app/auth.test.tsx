import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';

import { resetAuth, signIn } from '../support/auth';
import { fakeAuth, supabase, testSession } from '../support/fake-supabase';
import { pressSwift, swiftButton } from '../support/swift-ui';
import { routes } from './routes';

// Sign-in and the routes following the session, on iOS (SwiftUI buttons, see support/swift-ui).
const press = pressSwift;

async function type(label: string, text: string) {
  await act(() => fireEvent.changeText(screen.getByLabelText(label), text));
}

async function signInWithCode() {
  await press('Sign in');
  await type('Email address', 'anna@example.com');
  await press('Get a code by email');
  await type('Code from the email', '123456');
}

// The launch screen, as the root layout reaches it through `SplashScreen` from expo-router.
jest.mock('expo-router/build/utils/splash', () => ({
  ...jest.requireActual('expo-router/build/utils/splash'),
  hide: jest.fn(),
}));
const splash = jest.requireMock<{ hide: jest.Mock }>('expo-router/build/utils/splash');

beforeEach(() => {
  resetAuth();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('signed out', () => {
  it('should open on the two doors at launch, sign-in the main one, without the tabs', async () => {
    await renderRouter(routes);

    expect(screen).toHavePathname('/auth');
    expect(screen.getByRole('heading', { name: 'TourenBuddy' })).toBeOnTheScreen();
    expect(screen.getByRole('heading', { name: 'Plan tours with friends' })).toBeOnTheScreen();
    // The owner's call: signing in is the filled button, creating an account the glass one.
    const style = (label: string) =>
      (swiftButton(label).props.modifiers as { $type: string; style?: string }[]).find(
        (m) => m.$type === 'buttonStyle',
      )?.style;
    expect(style('Sign in')).toBe('glassProminent');
    expect(style('Create account')).toBe('glass');
    // On the photo, no card (owner, 2026-11-30): the glass door's word is white as the text there,
    // the filled one keeps the brand blue.
    const tint = (label: string) =>
      JSON.stringify(
        (swiftButton(label).props.modifiers as { $type: string }[]).find((m) => m.$type === 'tint'),
      );
    expect(tint('Create account')).toContain('#ffffff');
    expect(tint('Sign in')).toContain('#2563eb');
    // The ways to sign in wait behind its door.
    expect(screen.queryByLabelText('Password')).toBeNull();
    expect(screen.queryByText('Coming soon')).toBeNull();
  });

  it('should title each door with what it does', async () => {
    await renderRouter(routes);

    await press('Sign in');
    expect(screen).toHavePathname('/auth/sign-in');
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeOnTheScreen();

    await act(() => router.back());
    await press('Create account');
    expect(screen).toHavePathname('/auth/sign-up');
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeOnTheScreen();
  });

  it.each(['/calendar', '/inbox'])(
    'should answer a link to %s with sign-in, and open the map after signing in',
    async (url) => {
      await renderRouter(routes, { initialUrl: url });
      expect(screen).toHavePathname('/auth');

      await signInWithCode();

      expect(screen).toHavePathname('/');
    },
  );

  it('should sign in with the code and leave no way back to sign-in', async () => {
    await renderRouter(routes);

    await press('Sign in');
    await type('Email address', '  anna@example.com ');
    await press('Get a code by email');

    expect(screen).toHavePathname('/auth/verify-otp');
    expect(screen.getByRole('heading', { name: 'Sign in with a code' })).toBeOnTheScreen();
    expect(screen.getByText('anna@example.com')).toBeOnTheScreen();
    expect(supabase.auth.signInWithOtp).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'anna@example.com' }),
    );

    await type('Code from the email', '123456');

    expect(supabase.auth.verifyOtp).toHaveBeenCalledWith({
      email: 'anna@example.com',
      token: '123456',
      type: 'email',
    });
    expect(screen).toHavePathname('/');
    expect(router.canGoBack()).toBe(false);
  });

  it('should sign in with a password and leave no way back to sign-in', async () => {
    await renderRouter(routes);

    await press('Sign in');
    await type('Email address', 'anna@example.com');
    await type('Password', 'secret-123');
    await press('Sign in');

    expect(screen).toHavePathname('/');
    expect(router.canGoBack()).toBe(false);
  });

  it('should open the Password sheet once "Forgot password?" signed in with its code', async () => {
    await renderRouter(routes);

    await press('Sign in');
    await type('Email address', 'anna@example.com');
    await press('Forgot password?');
    expect(screen).toHavePathname('/auth/verify-otp');
    // Titled apart from a code sign-in's screen, which it otherwise resembles.
    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeOnTheScreen();
    expect(screen.getByText(/then you'll choose a new password/)).toBeOnTheScreen();
    await type('Code from the email', '123456');

    await waitFor(() => expect(screen).toHavePathname('/password'));
  });

  it('should open no Password sheet for a code sign-in after "Forgot password?" was left', async () => {
    await renderRouter(routes);

    await press('Sign in');
    await type('Email address', 'anna@example.com');
    await press('Forgot password?');
    await press('Use a different email address');
    expect(screen).toHavePathname('/auth/sign-in');
    expect(screen.getByLabelText('Email address')).toHaveDisplayValue('anna@example.com');
    await press('Get a code by email');
    await type('Code from the email', '123456');

    expect(screen).toHavePathname('/');
  });

  // No way to Create account on Sign in (owner, 2026-12-09): back is the two doors.
  it('should keep the address for a newcomer who took the Sign in door, back and through the other', async () => {
    await renderRouter(routes);

    await press('Sign in');
    await type('Email address', 'new@example.com');
    expect(screen.queryByText(/create one/i)).toBeNull();
    await act(() => router.back());
    expect(screen).toHavePathname('/auth');
    await press('Create account');

    expect(screen).toHavePathname('/auth/sign-up');
    expect(screen.getByLabelText('Email address')).toHaveDisplayValue('new@example.com');
  });

  it('should create an account without a password, through the code alone', async () => {
    await renderRouter(routes);

    await press('Create account');
    await type('Email address', 'new@example.com');
    await press('Create without a password');
    expect(screen).toHavePathname('/auth/verify-otp');
    expect(screen.getByRole('heading', { name: 'Confirm your email address' })).toBeOnTheScreen();
    await type('Code from the email', '123456');

    expect(screen).toHavePathname('/');
    expect(supabase.auth.updateUser).not.toHaveBeenCalled();
  });

  it('should go back from the code to correct the address, the password kept', async () => {
    await renderRouter(routes);

    await press('Create account');
    await type('Email address', 'nwe@example.com');
    await type('New password', 'Chosen-123');
    await press('Create account');
    await press('Use a different email address');

    expect(screen).toHavePathname('/auth/sign-up');
    expect(screen.getByLabelText('Email address')).toHaveDisplayValue('nwe@example.com');
    expect(screen.getByLabelText('New password')).toHaveDisplayValue('Chosen-123');
  });

  it('should create an account through the code and set its password after it', async () => {
    await renderRouter(routes);

    await press('Create account');
    await type('Email address', 'new@example.com');
    await type('New password', 'Chosen-123');
    await press('Create account');
    expect(screen).toHavePathname('/auth/verify-otp');
    expect(supabase.auth.updateUser).not.toHaveBeenCalled();

    await type('Code from the email', '123456');

    expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: 'Chosen-123' });
    expect(screen).toHavePathname('/');
    expect(router.canGoBack()).toBe(false);
  });

  it('should go back from the code screen to account creation as typed', async () => {
    await renderRouter(routes, { initialUrl: '/auth/sign-up' });
    await type('Email address', 'new@example.com');
    await type('New password', 'Chosen-123');
    await press('Create account');

    await act(() => router.back());

    expect(screen).toHavePathname('/auth/sign-up');
    expect(screen.getByLabelText('New password')).toHaveDisplayValue('Chosen-123');
  });

  it('should go back to the email screen with the address as typed', async () => {
    await renderRouter(routes);
    await press('Sign in');
    await type('Email address', 'anna@example.com');
    await press('Get a code by email');

    await act(() => router.back());

    expect(screen).toHavePathname('/auth/sign-in');
    expect(screen.getByLabelText('Email address')).toHaveDisplayValue('anna@example.com');
  });

  it('should send a code screen without an email back to the email screen', async () => {
    await renderRouter(routes, { initialUrl: '/auth/verify-otp' });
    expect(screen).toHavePathname('/auth');
  });
});

describe('signed in', () => {
  beforeEach(() => signIn());

  it('should open the map, not sign-in, at the sign-in address', async () => {
    await renderRouter(routes, { initialUrl: '/auth' });

    expect(screen).toHavePathname('/');
    expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull();
  });

  it('should keep the address the app was opened at', async () => {
    await renderRouter(routes, { initialUrl: '/inbox' });
    expect(screen).toHavePathname('/inbox');
  });

  it('should keep the launch screen until the session is known', async () => {
    let settle!: () => void;
    supabase.auth.getSession.mockReturnValueOnce(
      new Promise((resolve) => {
        settle = () => resolve({ data: { session: fakeAuth.session }, error: null });
      }) as never,
    );
    splash.hide.mockClear();

    await renderRouter(routes);
    expect(splash.hide).not.toHaveBeenCalled();

    await act(async () => settle());

    expect(splash.hide).toHaveBeenCalled();
    expect(screen).toHavePathname('/');
  });

  it('should sign out from the Profile tab', async () => {
    await renderRouter(routes, { initialUrl: '/profile' });
    // Who is signed in: the identity row, a SwiftUI button (no name yet: the email).
    expect(() => swiftButton('anna@example.com')).not.toThrow();

    await press('Sign out');

    expect(screen).toHavePathname('/auth');
    expect(router.canGoBack()).toBe(false);
  });

  it('should leave a sheet for sign-in when the server ends the session', async () => {
    await renderRouter(routes, { initialUrl: '/inbox' });

    await act(async () => fakeAuth.emit('SIGNED_OUT', null));

    expect(screen).toHavePathname('/auth');
    expect(router.canGoBack()).toBe(false);
  });

  it('should stay on the current screen when a refresh delivers the session again', async () => {
    await renderRouter(routes, { initialUrl: '/calendar' });

    await act(async () => fakeAuth.emit('TOKEN_REFRESHED', testSession()));

    expect(screen).toHavePathname('/calendar');
  });
});

describe('offline', () => {
  it('should open the app on the stored session and say so until it is confirmed', async () => {
    signIn();
    const stored = fakeAuth.session;
    fakeAuth.session = null;
    const { memory } = jest.requireMock('@/core/auth/auth-storage');
    memory.set('sb-127-auth-token', JSON.stringify(stored));
    supabase.auth.getSession.mockResolvedValueOnce({
      data: { session: null },
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    } as never);

    await renderRouter(routes, { initialUrl: '/profile' });

    // The status capsule is SwiftUI: an inert view carrying its label.
    const status = () =>
      screen.container.queryAll(
        (node) => node.props.title === 'Signed in offline · data may be out of date',
      );
    expect(screen).toHavePathname('/profile');
    expect(status()).toHaveLength(1);

    await act(async () => fakeAuth.emit('TOKEN_REFRESHED', testSession()));
    // It fades out, then goes.
    await waitFor(() => expect(status()).toHaveLength(0));
  });

  it('should not sign in with a session the server revoked', async () => {
    signIn();
    supabase.auth.getSession.mockResolvedValueOnce({
      data: { session: null },
      error: new AuthApiError('Invalid Refresh Token', 400, 'refresh_token_not_found'),
    } as never);

    await renderRouter(routes, { initialUrl: '/calendar' });

    expect(screen).toHavePathname('/auth');
  });
});
