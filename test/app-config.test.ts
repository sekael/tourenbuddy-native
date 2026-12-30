import type { ConfigContext, ExpoConfig } from 'expo/config';
import { readFileSync } from 'node:fs';

import eas from '../eas.json';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const association = read('public/.well-known/apple-app-site-association');
const migrations = readFileSync(
  'supabase/migrations/20261229200000_uat_app_push_tokens.sql',
  'utf8',
);

/** The app config as a build with this APP_VARIANT reads it. */
function configFor(variant: string | undefined): ExpoConfig {
  const before = process.env.APP_VARIANT;
  if (variant === undefined) delete process.env.APP_VARIANT;
  else process.env.APP_VARIANT = variant;
  try {
    let config!: ExpoConfig;
    jest.isolateModules(() => {
      const { default: build } = jest.requireActual<{
        default: (context: ConfigContext) => ExpoConfig;
      }>('../app.config');
      config = build({ config: {} } as ConfigContext);
    });
    return config;
  } finally {
    if (before === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = before;
  }
}

const hosts = (config: ExpoConfig) =>
  (config.android?.intentFilters ?? []).flatMap((filter) =>
    [filter.data ?? []].flat().map((entry) => entry.host),
  );

describe('app variants', () => {
  it('should keep the store identity as released', () => {
    const config = configFor('prod');

    expect(config).toMatchObject({ name: 'TourenBuddy', scheme: 'tourenbuddy' });
    expect(config.ios?.bundleIdentifier).toBe('ch.tourenbuddy.app');
    expect(config.android?.package).toBe('ch.tourenbuddy.app');
    expect(config.ios?.associatedDomains).toEqual([
      'webcredentials:tourenbuddy.ch',
      'applinks:tourenbuddy.ch',
    ]);
    expect(new Set(hosts(config))).toEqual(new Set(['tourenbuddy.ch']));
  });

  it('should never let the UAT app claim the production domain', () => {
    const config = configFor('uat');

    expect(config.ios?.bundleIdentifier).toBe('ch.tourenbuddy.app.uat');
    expect(config.android?.package).toBe('ch.tourenbuddy.app.uat');
    expect(config.scheme).toBe('tourenbuddy-uat');
    expect(config.ios?.associatedDomains).toEqual([
      'webcredentials:uat.tourenbuddy.ch',
      'applinks:uat.tourenbuddy.ch',
    ]);
    expect(new Set(hosts(config))).toEqual(new Set(['uat.tourenbuddy.ch']));
  });

  it('should build the UAT app as a release: no overlay permission', () => {
    const overlay = 'android.permission.SYSTEM_ALERT_WINDOW';

    expect(configFor('uat').android?.blockedPermissions).toContain(overlay);
    expect(configFor('dev').android?.blockedPermissions).not.toContain(overlay);
  });

  it.each([undefined, 'dev', 'UAT', 'production'])(
    'should fall back to the dev identity for APP_VARIANT=%s',
    (variant) => {
      expect(configFor(variant).ios?.bundleIdentifier).toBe('ch.tourenbuddy.app.dev');
    },
  );

  // Links, passkeys and push each need the app's id in a list outside the app config.
  it.each(['prod', 'uat', 'dev'])('should list the %s app wherever its id must be known', (v) => {
    const { ios } = configFor(v);
    const appId = `${ios?.appleTeamId}.${ios?.bundleIdentifier}`;

    expect(association.applinks.details[0].appIDs).toContain(appId);
    expect(association.webcredentials.apps).toContain(appId);
    expect(migrations).toContain(`'${ios?.bundleIdentifier}'`);
  });

  it('should build the test-track profiles with the UAT identity and never with production values', () => {
    expect(eas.build.preview).toMatchObject({
      environment: 'preview',
      env: { APP_VARIANT: 'uat' },
    });
    expect(eas.build.uat.extends).toBe('preview');
    expect(eas.build.production.env.APP_VARIANT).toBe('prod');
  });
});
