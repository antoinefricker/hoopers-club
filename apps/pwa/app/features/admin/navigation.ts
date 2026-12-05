import { canManageScopes, canManageUsers } from '@hoopers-club/core/access/rules';
import type { Actor } from '@hoopers-club/core/access/types';

/** What a user may reach in the administration. It only decides what the navigation shows. */
export type AdminPermissions = {
  users: boolean;
  invitations: boolean;
  scopes: boolean;
};

export type AdminNavItem = {
  key: 'dashboard' | 'users' | 'invitations' | 'scopes';
  label: string;
  to: string;
  /** One line shown on the dashboard. */
  description: string;
};

/**
 * The sections of the administration for this actor: managers and admins manage users and
 * invitations, admins also manage scopes. Every route still checks the rank itself.
 */
export function adminPermissions(actor: Actor): AdminPermissions {
  const manager = canManageUsers(actor);
  return { users: manager, invitations: manager, scopes: canManageScopes(actor) };
}

/** The navigation items for these permissions, in display order. */
export function adminNavigation(permissions: AdminPermissions): AdminNavItem[] {
  const items: AdminNavItem[] = [
    {
      key: 'dashboard',
      label: 'Tableau de bord',
      to: '/admin',
      description: 'Ce que vous pouvez gérer.',
    },
  ];
  if (permissions.users) {
    items.push({
      key: 'users',
      label: 'Utilisateurs',
      to: '/admin/utilisateurs',
      description: 'Rechercher des comptes, attribuer des rôles ou supprimer un compte.',
    });
  }
  if (permissions.invitations) {
    items.push({
      key: 'invitations',
      label: 'Invitations',
      to: '/admin/invitations',
      description: 'Inviter de nouvelles personnes à créer un compte.',
    });
  }
  if (permissions.scopes) {
    items.push({
      key: 'scopes',
      label: 'Périmètres',
      to: '/admin/perimetres',
      description: 'Créer et organiser les périmètres qui regroupent les contenus.',
    });
  }
  return items;
}
