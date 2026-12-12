import type { Actor } from '@hoopers-club/core/access/types';
import { describe, expect, it } from 'vitest';

import { buildInvitationOptions } from './invitation-options';

const SCOPE = '11111111-1111-4111-8111-111111111111';

describe('buildInvitationOptions', () => {
  it('offers nothing to someone who cannot invite', () => {
    const viewer: Actor = { userId: 'u1', assignments: [] };
    expect(buildInvitationOptions(viewer, [{ id: SCOPE, label: 'Partenaires' }])).toEqual([]);
  });

  it('labels the options with the scope they are limited to', () => {
    const admin: Actor = { userId: 'u1', assignments: [{ role: 'admin', scopeId: null }] };
    const options = buildInvitationOptions(admin, [{ id: SCOPE, label: 'Partenaires' }]);

    expect(options.some((option) => option.label.includes('Partenaires'))).toBe(true);
    expect(options.every((option) => option.value.length > 0)).toBe(true);
  });
});
