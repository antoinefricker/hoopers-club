import type { Actor, Assignment } from '@hoopers-club/core/access/types';
import { describe, expect, it } from 'vitest';

import { adminNavigation, adminPermissions } from './navigation';

const S1 = '11111111-1111-4111-8111-111111111111';

const person = (...assignments: Assignment[]): Actor => ({ userId: 'u', assignments });
const global = (role: Assignment['role']): Assignment => ({ role, scopeId: null });

const labels = (actor: Actor) => adminNavigation(adminPermissions(actor)).map((item) => item.label);

describe('adminPermissions', () => {
  it.each<
    [
      string,
      Actor,
      {
        pages: boolean;
        media: boolean;
        users: boolean;
        invitations: boolean;
        scopes: boolean;
        blockTypes: boolean;
      },
    ]
  >([
    [
      'an editor',
      person(global('editor')),
      {
        pages: true,
        media: true,
        users: false,
        invitations: false,
        scopes: false,
        blockTypes: false,
      },
    ],
    [
      'a scoped editor',
      person({ role: 'editor', scopeId: S1 }),
      {
        pages: true,
        media: true,
        users: false,
        invitations: false,
        scopes: false,
        blockTypes: false,
      },
    ],
    [
      'a global manager',
      person(global('manager')),
      {
        pages: true,
        media: true,
        users: true,
        invitations: true,
        scopes: false,
        blockTypes: false,
      },
    ],
    [
      'a scoped manager',
      person({ role: 'manager', scopeId: S1 }),
      {
        pages: true,
        media: true,
        users: true,
        invitations: true,
        scopes: false,
        blockTypes: false,
      },
    ],
    [
      'an admin',
      person(global('admin')),
      { pages: true, media: true, users: true, invitations: true, scopes: true, blockTypes: true },
    ],
  ])('for %s', (_label, actor, expected) => {
    expect(adminPermissions(actor)).toEqual(expected);
  });
});

describe('adminNavigation', () => {
  it('shows an editor the dashboard and the media library', () => {
    expect(labels(person(global('editor')))).toEqual(['Tableau de bord', 'Pages', 'Médias']);
  });

  it('adds users and invitations for a manager', () => {
    expect(labels(person(global('manager')))).toEqual([
      'Tableau de bord',
      'Pages',
      'Médias',
      'Utilisateurs',
      'Invitations',
    ]);
  });

  it('adds scopes for an admin', () => {
    expect(labels(person(global('admin')))).toEqual([
      'Tableau de bord',
      'Pages',
      'Médias',
      'Utilisateurs',
      'Invitations',
      'Périmètres',
      'Types de blocs',
    ]);
  });

  it('points every item to the administration', () => {
    const items = adminNavigation({
      pages: true,
      media: true,
      users: true,
      invitations: true,
      scopes: true,
      blockTypes: true,
    });

    expect(items.map((item) => item.to)).toEqual([
      '/admin',
      '/admin/pages',
      '/admin/medias',
      '/admin/utilisateurs',
      '/admin/invitations',
      '/admin/perimetres',
      '/admin/types-de-blocs',
    ]);
  });

  it('shows nothing the permissions do not give', () => {
    const items = adminNavigation({
      pages: false,
      media: false,
      users: false,
      invitations: false,
      scopes: true,
      blockTypes: false,
    });

    expect(items.map((item) => item.key)).toEqual(['dashboard', 'scopes']);
  });
});
