import type { Actor, Assignment } from '@hoopers-club/core/access/types';
import { describe, expect, it } from 'vitest';

import { selectablePageRoles, selectableScopeChoices } from './page-options';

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

    expect(selectablePageRoles(editorOfA, A)).toEqual(['editor', 'member', 'viewer', 'public']);
    // On another scope they hold nothing more than a signed-in viewer.
    expect(selectablePageRoles(editorOfA, B)).toEqual(['viewer', 'public']);
    expect(selectablePageRoles(person({ role: 'admin', scopeId: null }), null)).toHaveLength(6);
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

describe('selectableScopeChoices', () => {
  it('offers everything a global manager may choose, and "inherit" first', () => {
    const choices = selectableScopeChoices(
      person({ role: 'manager', scopeId: null }),
      { scopeId: null },
      scopes,
      'Hériter du parent',
    );

    expect(choices).toEqual([
      { value: 'inherit', label: 'Hériter du parent' },
      { value: 'none', label: 'Aucun périmètre' },
      { value: A, label: 'Jeunes' },
      { value: B, label: 'Partenaires' },
    ]);
  });

  it('keeps a scoped manager to the scopes they manage, with no widening choice', () => {
    const choices = selectableScopeChoices(
      person({ role: 'manager', scopeId: A }),
      { scopeId: A },
      scopes,
      'Hériter',
    );

    // `inherit` and `none` can widen the audience: they need a global role. One scope is no choice.
    expect(choices).toBeNull();
  });

  it('gives an editor nothing to choose', () => {
    expect(
      selectableScopeChoices(
        person({ role: 'editor', scopeId: null }),
        { scopeId: null },
        scopes,
        'H',
      ),
    ).toBeNull();
  });

  it('lets a new page inherit or take a scope the person manages', () => {
    const choices = selectableScopeChoices(
      person({ role: 'manager', scopeId: A }, { role: 'manager', scopeId: B }),
      null,
      scopes,
      'Hériter du parent',
    );

    expect(choices?.map((choice) => choice.value)).toEqual(['inherit', A, B]);
  });
});
