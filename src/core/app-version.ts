import * as Application from 'expo-application';

/**
 * The installed app's version as shown to users. The UAT app (#130) adds its build number: several
 * builds of one version reach its testers, and a report has to name one.
 */
export function nativeVersionLabel(): string {
  const version = Application.nativeApplicationVersion ?? '–';
  const uat = Application.applicationId?.endsWith('.uat');
  return uat ? `${version} (${Application.nativeBuildVersion ?? '–'})` : version;
}
