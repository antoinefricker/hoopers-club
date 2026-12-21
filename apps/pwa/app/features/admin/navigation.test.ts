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
        posts: boolean;
        plays: boolean;
        taxonomy: boolean;
        media: boolean;
        users: boolean;
        invitations: boolean;
        scopes: boolean;
        blockTypes: boolean;
        siteHeader: boolean;
        menus: boolean;
        redirects: boolean;
      },
    ]
  >([
    [
      'an editor',
      person(global('editor')),
      {
        pages: true,
        posts: true,
        plays: true,
        taxonomy: false,
        media: true,
        users: false,
        invitations: false,
        scopes: false,
        blockTypes: false,
        siteHeader: false,
        menus: false,
        redirects: false,
      },
    ],
    [
      'a scoped editor',
      person({ role: 'editor', scopeId: S1 }),
      {
        pages: true,
        posts: true,
        plays: true,
        taxonomy: false,
        media: true,
        users: false,
        invitations: false,
        scopes: false,
        blockTypes: false,
        siteHeader: false,
        menus: false,
        redirects: false,
      },
    ],
    [
      'a global manager',
      person(global('manager')),
      {
        pages: true,
        posts: true,
        plays: true,
        taxonomy: true,
        media: true,
        users: true,
        invitations: true,
        scopes: false,
        blockTypes: false,
        siteHeader: false,
        menus: true,
        redirects: false,
      },
    ],
    [
      'a scoped manager',
      person({ role: 'manager', scopeId: S1 }),
      {
        pages: true,
        posts: true,
        plays: true,
        taxonomy: false,
        media: true,
        users: true,
        invitations: true,
        scopes: false,
        blockTypes: false,
        siteHeader: false,
        menus: false,
        redirects: false,
      },
    ],
    [
      'an admin',
      person(global('admin')),
      {
        pages: true,
        posts: true,
        plays: true,
        taxonomy: true,
        media: true,
        users: true,
        invitations: true,
        scopes: true,
        blockTypes: true,
        siteHeader: true,
        menus: true,
        redirects: true,
      },
    ],
  ])('for %s', (_label, actor, expected) => {
    expect(adminPermissions(actor)).toEqual(expected);
  });
});

describe('adminNavigation', () => {
  it('shows an editor the dashboard and the media library', () => {
    expect(labels(person(global('editor')))).toEqual([
      'Tableau de bord',
      'Pages',
      'Articles',
      'Systèmes de jeu',
      'Médias',
    ]);
  });

  it('adds users and invitations for a manager', () => {
    expect(labels(person(global('manager')))).toEqual([
      'Tableau de bord',
      'Pages',
      'Articles',
      'Systèmes de jeu',
      'Catégories et étiquettes',
      'Médias',
      'Menus',
      'Utilisateurs',
      'Invitations',
    ]);
  });

  it('adds scopes for an admin', () => {
    expect(labels(person(global('admin')))).toEqual([
      'Tableau de bord',
      'Pages',
      'Articles',
      'Systèmes de jeu',
      'Catégories et étiquettes',
      'Médias',
      'Bannière',
      'Menus',
      'Types de blocs',
      'Redirections',
      'Utilisateurs',
      'Invitations',
      'Périmètres',
    ]);
  });

  it('points every item to the administration', () => {
    const items = adminNavigation({
      pages: true,
      posts: true,
      plays: true,
      taxonomy: true,
      media: true,
      users: true,
      invitations: true,
      scopes: true,
      blockTypes: true,
      siteHeader: true,
      menus: true,
      redirects: true,
    });

    expect(items.map((item) => item.to)).toEqual([
      '/admin',
      '/admin/pages',
      '/admin/articles',
      '/admin/systemes',
      '/admin/categories',
      '/admin/medias',
      '/admin/entete',
      '/admin/menus',
      '/admin/types-de-blocs',
      '/admin/redirections',
      '/admin/utilisateurs',
      '/admin/invitations',
      '/admin/perimetres',
    ]);
  });

  it('shows nothing the permissions do not give', () => {
    const items = adminNavigation({
      pages: false,
      posts: false,
      plays: false,
      taxonomy: false,
      media: false,
      users: false,
      invitations: false,
      scopes: true,
      blockTypes: false,
      siteHeader: false,
      menus: false,
      redirects: false,
    });

    expect(items.map((item) => item.key)).toEqual(['dashboard', 'scopes']);
  });

  it('groups pages, posts, plays, media, block types, the site header, menus and redirections under "Contenus" and users, invitations and scopes under "Accès"', () => {
    const items = adminNavigation({
      pages: true,
      posts: true,
      plays: true,
      taxonomy: true,
      media: true,
      users: true,
      invitations: true,
      scopes: true,
      blockTypes: true,
      siteHeader: true,
      menus: true,
      redirects: true,
    });

    expect(items.filter((item) => item.section === 'Contenus').map((item) => item.label)).toEqual([
      'Pages',
      'Articles',
      'Systèmes de jeu',
      'Catégories et étiquettes',
      'Médias',
      'Bannière',
      'Menus',
      'Types de blocs',
      'Redirections',
    ]);
    expect(items.filter((item) => item.section === 'Accès').map((item) => item.label)).toEqual([
      'Utilisateurs',
      'Invitations',
      'Périmètres',
    ]);
    expect(items.filter((item) => item.section === undefined).map((item) => item.key)).toEqual([
      'dashboard',
    ]);
  });
});
