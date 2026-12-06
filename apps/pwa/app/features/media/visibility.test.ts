import { ROLES } from '@hoopers-club/core/access/types';
import { describe, expect, it } from 'vitest';

import { DEFAULT_MIN_ROLE, VISIBILITY_OPTIONS, visibilityLabel } from './visibility';

describe('visibility', () => {
  it('offers every role exactly once, from the widest audience to the narrowest', () => {
    expect(VISIBILITY_OPTIONS.map((option) => option.value)).toEqual([
      'public',
      'viewer',
      'member',
      'editor',
      'manager',
      'admin',
    ]);
    expect([...VISIBILITY_OPTIONS.map((option) => option.value)].sort()).toEqual([...ROLES].sort());
  });

  it('labels each role in French', () => {
    expect(visibilityLabel('public')).toBe('Public');
    expect(visibilityLabel('viewer')).toBe('Comptes connectés');
    expect(visibilityLabel('admin')).toBe('Administrateurs');
  });

  it('keeps new images for signed-in accounts unless said otherwise', () => {
    expect(DEFAULT_MIN_ROLE).toBe('viewer');
  });
});
