import type { Actor, Assignment } from '@hoopers-club/core/access/types';
import { describe, expect, it } from 'vitest';

import { selectablePageRoles, selectablePageScopes } from './page-options';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const scopes = [
  { id: A, label: 'Jeunes' },
  { id: B, label: 'Partenaires' },
];
const person = (...assignments: Assignment[]): Actor => ({ userId: 'u', assignments });

describe('selectablePageRoles', () => {
  it('stops at the role the person holds on the page', () => {
    const editorOfA = person({ role: 'editor', scopeId: A });

    expect(selectablePageRoles(editorOfA, [A])).toEqual(['editor', 'member', 'viewer', 'public']);
    // On another scope they hold nothing more than a signed-in viewer.
    expect(selectablePageRoles(editorOfA, [B])).toEqual(['viewer', 'public']);
    expect(selectablePageRoles(person({ role: 'admin', scopeId: null }), [])).toHaveLength(6);
  });

  it('uses the highest role held anywhere for a page whose parent is not chosen yet', () => {
    expect(selectablePageRoles(person({ role: 'manager', scopeId: A }), 'any')).toEqual([
      'manager',
      'editor',
      'member',
      'viewer',
      'public',
    ]);
  });
});

describe('selectablePageScopes', () => {
  it('offers every scope to a global manager, who may also inherit', () => {
    const choices = selectablePageScopes(
      person({ role: 'manager', scopeId: null }),
      { scopeIds: [], ownScopeIds: [] },
      scopes,
    );

    expect(choices).toEqual({
      options: [
        { id: A, label: 'Jeunes', locked: false },
        { id: B, label: 'Partenaires', locked: false },
      ],
      canInherit: true,
      disabled: false,
    });
  });

  it('keeps a scoped manager to their scope, locks the others of the page, and bars inheriting', () => {
    const choices = selectablePageScopes(
      person({ role: 'manager', scopeId: A }),
      { scopeIds: [A, B], ownScopeIds: [A, B] },
      scopes,
    );

    expect(choices.canInherit).toBe(false);
    expect(choices.disabled).toBe(false);
    expect(choices.options).toEqual([
      { id: A, label: 'Jeunes', locked: false },
      { id: B, label: 'Partenaires', locked: true },
    ]);
  });

  it('gives an editor nothing to change', () => {
    const choices = selectablePageScopes(
      person({ role: 'editor', scopeId: A }),
      { scopeIds: [A], ownScopeIds: [A] },
      scopes,
    );

    expect(choices.disabled).toBe(true);
    expect(choices.canInherit).toBe(false);
    expect(choices.options).toEqual([{ id: A, label: 'Jeunes', locked: true }]);
  });

  it('lets a new page inherit or take scopes the person manages', () => {
    const choices = selectablePageScopes(
      person({ role: 'manager', scopeId: A }, { role: 'editor', scopeId: B }),
      null,
      scopes,
    );

    expect(choices.canInherit).toBe(true);
    expect(choices.options.map((option) => option.id)).toEqual([A]);
    expect(choices.disabled).toBe(false);
  });

  it('closes the field of a new page when no scope may be given', () => {
    const choices = selectablePageScopes(person({ role: 'editor', scopeId: A }), null, scopes);

    expect(choices.disabled).toBe(true);
  });
});
