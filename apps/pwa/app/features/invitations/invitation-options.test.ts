import type { Actor } from '@hoopers-club/core/access/types';
import { describe, expect, it } from 'vitest';

import { buildInvitationOptions } from './invitation-options';

const SCOPE = '11111111-1111-4111-8111-111111111111';
const scopes = [{ id: SCOPE, label: 'Partenaires' }];

describe('buildInvitationOptions', () => {
  it('offers nothing to someone who cannot invite', () => {
    const viewer: Actor = { userId: 'u1', assignments: [] };
    expect(buildInvitationOptions(viewer, scopes)).toEqual([]);
  });

  it('groups the allowed pairs by role, with « Global » first and then the scopes', () => {
    const admin: Actor = { userId: 'u1', assignments: [{ role: 'admin', scopeId: null }] };

    const choices = buildInvitationOptions(admin, scopes);

    expect(choices.map((choice) => choice.role)).toEqual(['admin', 'manager', 'editor', 'member']);
    expect(choices.find((choice) => choice.role === 'admin')?.scopes).toEqual([
      { value: 'global', label: 'Global' },
    ]);
    expect(choices.find((choice) => choice.role === 'editor')).toEqual({
      role: 'editor',
      label: 'Éditeur',
      scopes: [
        { value: 'global', label: 'Global' },
        { value: SCOPE, label: 'Partenaires' },
      ],
    });
  });

  it('offers a scoped manager only their scopes, and never admin', () => {
    const scoped: Actor = { userId: 'u1', assignments: [{ role: 'manager', scopeId: SCOPE }] };

    const choices = buildInvitationOptions(scoped, [
      ...scopes,
      { id: '22222222-2222-4222-8222-222222222222', label: 'Autre' },
    ]);

    expect(choices.map((choice) => choice.role)).toEqual(['manager', 'editor', 'member']);
    for (const choice of choices) {
      expect(choice.scopes).toEqual([{ value: SCOPE, label: 'Partenaires' }]);
    }
  });

  it('offers a global manager every role but admin, global or scoped', () => {
    const manager: Actor = { userId: 'u1', assignments: [{ role: 'manager', scopeId: null }] };

    const choices = buildInvitationOptions(manager, scopes);

    expect(choices.map((choice) => choice.role)).not.toContain('admin');
    expect(choices.find((choice) => choice.role === 'manager')?.scopes).toHaveLength(2);
  });
});
