import { sessionUser } from '@/core/auth/session-user';
import { useUserProfileStore } from '@/features/user/presentation/stores/user-profile-store';

// «Später» on the name step and the welcome's skip hold on this device for that account (owner,
// #38 review): the next launch doesn't ask again, another account on the device still is asked.
const launchAs = (id: string) => {
  useUserProfileStore.getState().clear();
  sessionUser.setState({ id });
  useUserProfileStore.getState().start();
};

afterEach(() => useUserProfileStore.getState().clear());

it('should remember what was put off for the next launch, for that account only', () => {
  launchAs('anna');
  useUserProfileStore.getState().skipOnboarding();
  useUserProfileStore.getState().skipTourAtSignIn();

  launchAs('anna');
  expect(useUserProfileStore.getState()).toMatchObject({ nameSkipped: true, welcomeSkipped: true });

  launchAs('ben');
  expect(useUserProfileStore.getState()).toMatchObject({
    nameSkipped: false,
    welcomeSkipped: false,
  });
});
