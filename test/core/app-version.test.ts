import * as Application from 'expo-application';

import { nativeVersionLabel } from '@/core/app-version';

jest.mock('expo-application', () => ({}));

const install = (app: Partial<Record<keyof typeof Application, string | null>>) =>
  Object.assign(Application, { nativeBuildVersion: '42', ...app });

describe('native version label', () => {
  it('should name the build in the UAT app', () => {
    install({ applicationId: 'ch.tourenbuddy.app.uat', nativeApplicationVersion: '1.9.0' });

    expect(nativeVersionLabel()).toBe('1.9.0 (42)');
  });

  it('should show the version alone in the store app', () => {
    install({ applicationId: 'ch.tourenbuddy.app', nativeApplicationVersion: '1.9.0' });

    expect(nativeVersionLabel()).toBe('1.9.0');
  });

  it('should survive a missing version and app id', () => {
    install({ applicationId: null, nativeApplicationVersion: null });

    expect(nativeVersionLabel()).toBe('–');
  });
});
