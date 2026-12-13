import { describe, expect, it } from 'vitest';

import type { Actor } from '../access/types';
import { canManageRedirects, checkRedirectPath } from './rules';

const actor = (...assignments: Actor['assignments']): Actor => ({ userId: 'u', assignments });

describe('canManageRedirects', () => {
  it('is for a global admin only', () => {
    expect(canManageRedirects(actor({ role: 'admin', scopeId: null }))).toBe(true);
    expect(canManageRedirects(actor({ role: 'admin', scopeId: 'scope' }))).toBe(false);
    expect(canManageRedirects(actor({ role: 'manager', scopeId: null }))).toBe(false);
    expect(canManageRedirects(actor())).toBe(false);
  });
});

describe('checkRedirectPath', () => {
  it('normalizes slashes and case', () => {
    expect(checkRedirectPath(' /Equipes/Seniors/ ')).toEqual({
      valid: true,
      path: 'equipes/seniors',
    });
  });

  it.each(['', '/', '  ', 'a/b/c/d', 'two  words', 'a--b', '-a', 'é', 'a/b c'])(
    'refuses %j',
    (raw) => {
      expect(checkRedirectPath(raw)).toEqual({ valid: false, reason: 'invalid_path' });
    },
  );

  it('refuses a reserved first segment, but not a nested one', () => {
    expect(checkRedirectPath('admin')).toEqual({ valid: false, reason: 'reserved_path' });
    expect(checkRedirectPath('blog/post')).toEqual({ valid: false, reason: 'reserved_path' });
    expect(checkRedirectPath('club/admin')).toEqual({ valid: true, path: 'club/admin' });
  });
});
