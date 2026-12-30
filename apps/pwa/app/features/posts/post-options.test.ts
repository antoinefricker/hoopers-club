import type { Actor } from '@hoopers-club/core/access/types';
import { describe, expect, it } from 'vitest';

import { selectablePostRoles, selectablePostScopes } from './post-options';

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';
const actor = (...assignments: Actor['assignments']): Actor => ({ userId: 'u', assignments });

describe('selectablePostRoles', () => {
  it('goes up to the role the person holds on the scope of the post', () => {
    const scoped = actor({ role: 'editor', scopeId: S1 });
    expect(selectablePostRoles(scoped, [S1])).toEqual(['editor', 'member', 'viewer', 'public']);
    // Elsewhere, a signed-in person is a viewer.
    expect(selectablePostRoles(scoped, [S2])).toEqual(['viewer', 'public']);
  });

  it('counts a global role on any scope, and only that one with no scope', () => {
    const global = actor({ role: 'manager', scopeId: null });
    expect(selectablePostRoles(global, [])).toEqual([
      'manager',
      'editor',
      'member',
      'viewer',
      'public',
    ]);
    expect(selectablePostRoles(actor({ role: 'editor', scopeId: S1 }), [])).toEqual([
      'viewer',
      'public',
    ]);
  });

  it('uses the highest role held anywhere while the scope is not chosen yet', () => {
    expect(selectablePostRoles(actor({ role: 'editor', scopeId: S1 }), 'any')).toEqual([
      'editor',
      'member',
      'viewer',
      'public',
    ]);
  });
});

describe('selectablePostScopes', () => {
  const scopes = [
    { id: S1, label: 'Jeunes' },
    { id: S2, label: 'Partenaires' },
  ];

  it('offers a new post the scopes the core allows', () => {
    const choices = selectablePostScopes(actor({ role: 'editor', scopeId: S1 }), null, scopes, [
      { id: S1, label: 'Jeunes' },
    ]);

    expect(choices).toEqual({ options: [{ id: S1, label: 'Jeunes' }], disabled: false });
  });

  it('locks the scopes of a post that its manager does not manage', () => {
    const choices = selectablePostScopes(
      actor({ role: 'manager', scopeId: S1 }),
      { scopeIds: [S1, S2] },
      scopes,
      [],
    );

    expect(choices.disabled).toBe(false);
    expect(choices.options).toEqual([
      { id: S1, label: 'Jeunes', locked: false },
      { id: S2, label: 'Partenaires', locked: true },
    ]);
  });

  it('closes the field for an editor', () => {
    const choices = selectablePostScopes(
      actor({ role: 'editor', scopeId: S1 }),
      { scopeIds: [S1] },
      scopes,
      [],
    );

    expect(choices.disabled).toBe(true);
    expect(choices.options).toEqual([{ id: S1, label: 'Jeunes', locked: true }]);
  });
});
