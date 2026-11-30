/**
 * Returns `target` when it is a path inside this site, and `fallback` otherwise.
 * Used for the `redirectTo` parameter of the login page, so that a crafted link can never
 * send a user to another site (open redirect).
 */
export function safeRedirect(target: unknown, fallback = '/'): string {
  if (typeof target !== 'string' || !target.startsWith('/')) {
    return fallback;
  }
  // Browsers treat `//host` and `/\host` as a URL on another host, and some strip
  // control characters (tabs, newlines) before parsing.
  if (target.startsWith('//') || target.includes('\\') || hasControlCharacter(target)) {
    return fallback;
  }
  // The final guard: the path must resolve to the same origin.
  const base = 'http://safe-redirect.invalid';
  try {
    return new URL(target, base).origin === base ? target : fallback;
  } catch {
    return fallback;
  }
}

function hasControlCharacter(value: string) {
  return [...value].some((char) => {
    const code = char.charCodeAt(0);
    return code <= 0x1f || code === 0x7f;
  });
}
