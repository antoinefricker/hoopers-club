export const SIDEBAR_COOKIE_NAME = 'sidebar_state';
/** One year: the choice is a preference, not a session value. */
export const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * Reads whether the menu is expanded from a `Cookie` request header.
 * The cookie holds `true` (expanded) or `false` (collapsed); anything else, or no cookie, means
 * expanded. The last occurrence wins, as it is the most recently written one.
 */
export function parseSidebarCookie(header: string | null): boolean {
  let open = true;
  for (const part of (header ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name !== SIDEBAR_COOKIE_NAME) continue;
    if (value === 'true') open = true;
    else if (value === 'false') open = false;
  }
  return open;
}
