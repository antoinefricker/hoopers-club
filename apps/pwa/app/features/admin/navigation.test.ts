import type { Actor, Assignment } from '@hoopers-club/core/access/types';
import { describe, expect, it } from 'vitest';

import { adminNavigation, adminPermissions } from './navigation';

const S1 = '11111111-1111-4111-8111-111111111111';

const person = (...assignments: Assignment[]): Actor => ({ userId: 'u', assignments });
const global = (role: Assignment['role']): Assignment => ({ role, scopeId: null });

const labels = (actor: Actor) => adminNavigation(adminPermissions(actor)).map((item) => item.label);

describe('adminPermissions', () => {
  it.each<[string, Actor, { users: boolean; invitations: boolean; scopes: boolean }]>([
    ['an editor', person(global('editor')), { users: false, invitations: false, scopes: false }],
    [
      'a scoped editor',
      person({ role: 'editor', scopeId: S1 }),
      { users: false, invitations: false, scopes: false },
    ],
    [
      'a global manager',
      person(global('manager')),
      { users: true, invitations: true, scopes: false },
    ],
    [
      'a scoped manager',
      person({ role: 'manager', scopeId: S1 }),
      { users: true, invitations: true, scopes: false },
    ],
    ['an admin', person(global('admin')), { users: true, invitations: true, scopes: true }],
  ])('for %s', (_label, actor, expected) => {
    expect(adminPermissions(actor)).toEqual(expected);
  });
});

describe('adminNavigation', () => {
  it('shows an editor the dashboard only', () => {
    expect(labels(person(global('editor')))).toEqual(['Tableau de bord']);
  });

  it('adds users and invitations for a manager', () => {
    expect(labels(person(global('manager')))).toEqual([
      'Tableau de bord',
      'Utilisateurs',
      'Invitations',
    ]);
  });

  it('adds scopes for an admin', () => {
    expect(labels(person(global('admin')))).toEqual([
      'Tableau de bord',
      'Utilisateurs',
      'Invitations',
      'Périmètres',
    ]);
  });

  it('points every item to the administration', () => {
    const items = adminNavigation({ users: true, invitations: true, scopes: true });

    expect(items.map((item) => item.to)).toEqual([
      '/admin',
      '/admin/utilisateurs',
      '/admin/invitations',
      '/admin/perimetres',
    ]);
  });

  it('shows nothing the permissions do not give', () => {
    const items = adminNavigation({ users: false, invitations: false, scopes: true });

    expect(items.map((item) => item.key)).toEqual(['dashboard', 'scopes']);
  });
});
