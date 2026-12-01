/**
 * A push link on the origin that received it: the Worker sends one `APP_URL` to every
 * subscription, but the web app is served on several domains, each with its own session.
 * Only the link's path and query survive; the result can never leave `origin`.
 */
export function onOwnOrigin(link: string, origin: string): string {
  const { pathname, search } = new URL(link, origin);
  // Appended after our own slash: `//host` paths stay paths.
  return `${origin}/${pathname.replace(/^\//, '')}${search}`;
}
