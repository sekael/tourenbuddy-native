import { hasAuthPhoto } from '@/features/auth/presentation/web/auth-photo.web';

// The photo is the root layout's layer on these pages only: a page elsewhere keeps the app's own
// background, and the legal text is a light page without it.
describe('hasAuthPhoto', () => {
  it.each(['/', '/auth/sign-in', '/auth/sign-up', '/auth/verify-otp'])(
    'should show the photo on %s',
    (path) => {
      expect(hasAuthPhoto(path)).toBe(true);
    },
  );

  it.each(['/auth/legal', '/map', '/contacts', '/accept-terms', '/terms'])(
    'should not show the photo on %s',
    (path) => {
      expect(hasAuthPhoto(path)).toBe(false);
    },
  );
});
