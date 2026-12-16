/**
 * The paths a member of the public can land on.
 *
 * A yard-sign QR code points at /l/<mls>, an open house sign-in card points at
 * /oh/<code>, and a listing presentation is sent to one seller at /p/<code>.
 * Everything else in this app is an internal tool.
 *
 * The list lives here rather than inside a component because two different
 * pieces of chrome need the same answer — the masthead, which must not offer a
 * stranger a "Log a Closing" tab, and the footer, which must not tell them they
 * are looking at an internal tool. Two copies of this list would eventually
 * disagree, and the failure would be silent and public.
 *
 * Not server-only: both callers are client components, because the question is
 * "what path is the browser on".
 */
const PUBLIC_PREFIXES = ["/oh/", "/l/", "/p/"];

export function isPublicPath(path: string): boolean {
  return PUBLIC_PREFIXES.some((prefix) => path.startsWith(prefix));
}
