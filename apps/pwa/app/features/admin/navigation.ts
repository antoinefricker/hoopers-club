import {
  atLeast,
  canManageScopes,
  canManageUsers,
  highestRole,
} from '@hoopers-club/core/access/rules';
import type { Actor } from '@hoopers-club/core/access/types';
import { canManageBlockTypeRules } from '@hoopers-club/core/layouts/rules';
import { canManageMenus } from '@hoopers-club/core/menus/rules';
import { canManageTaxonomy } from '@hoopers-club/core/posts/rules';
import { canManageRedirects } from '@hoopers-club/core/redirects/rules';
import { canManageSiteSettings } from '@hoopers-club/core/site/rules';

/** What a user may reach in the administration. It only decides what the navigation shows. */
export type AdminPermissions = {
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
};

export type AdminNavItem = {
  key:
    | 'dashboard'
    | 'pages'
    | 'posts'
    | 'plays'
    | 'taxonomy'
    | 'media'
    | 'users'
    | 'invitations'
    | 'scopes'
    | 'blockTypes'
    | 'siteHeader'
    | 'menus'
    | 'redirects';
  label: string;
  /** The titled section of the menu this item belongs to; none for an item on its own. */
  section?: string;
  to: string;
  /** One line shown on the dashboard. */
  description: string;
};

/**
 * The sections of the administration for this actor: editors and above use the pages and the media
 * library,
 * managers and admins manage users and invitations, admins also manage scopes, block types and redirects. Every route still
 * checks the rank itself.
 */
export function adminPermissions(actor: Actor): AdminPermissions {
  const manager = canManageUsers(actor);
  return {
    pages: atLeast(highestRole(actor.assignments), 'editor'),
    posts: atLeast(highestRole(actor.assignments), 'editor'),
    plays: atLeast(highestRole(actor.assignments), 'editor'),
    taxonomy: canManageTaxonomy(actor),
    media: atLeast(highestRole(actor.assignments), 'editor'),
    users: manager,
    invitations: manager,
    scopes: canManageScopes(actor),
    blockTypes: canManageBlockTypeRules(actor).allowed,
    siteHeader: canManageSiteSettings(actor),
    menus: canManageMenus(actor),
    redirects: canManageRedirects(actor),
  };
}

const CONTENT_SECTION = 'Contenus';
const ACCESS_SECTION = 'Accès';

/** The navigation items for these permissions, in display order: the content sections (pages, posts, plays, taxonomy, media, site banner, menus, block types, redirects) are grouped under "Contenus" and the access ones (users, invitations, scopes) under "Accès". */
export function adminNavigation(permissions: AdminPermissions): AdminNavItem[] {
  const items: AdminNavItem[] = [
    {
      key: 'dashboard',
      label: 'Tableau de bord',
      to: '/admin',
      description: 'Ce que vous pouvez gérer.',
    },
  ];
  if (permissions.pages) {
    items.push({
      key: 'pages',
      label: 'Pages',
      section: CONTENT_SECTION,
      to: '/admin/pages',
      description: 'Créer et organiser les pages du site, leur mise en page et leur publication.',
    });
  }
  if (permissions.posts) {
    items.push({
      key: 'posts',
      label: 'Articles',
      section: CONTENT_SECTION,
      to: '/admin/articles',
      description: 'Écrire et publier les articles du blog, avec leurs catégories et étiquettes.',
    });
  }
  if (permissions.plays) {
    items.push({
      key: 'plays',
      label: 'Systèmes de jeu',
      section: CONTENT_SECTION,
      to: '/admin/systemes',
      description: 'Dessiner les systèmes de jeu, les animer et choisir qui peut les voir.',
    });
  }
  if (permissions.taxonomy) {
    items.push({
      key: 'taxonomy',
      label: 'Catégories et étiquettes',
      section: CONTENT_SECTION,
      to: '/admin/categories',
      description: 'Créer, renommer et supprimer les catégories et les étiquettes des articles.',
    });
  }
  if (permissions.media) {
    items.push({
      key: 'media',
      label: 'Médias',
      section: CONTENT_SECTION,
      to: '/admin/medias',
      description: 'Téléverser des images et choisir qui peut les voir.',
    });
  }
  if (permissions.siteHeader) {
    items.push({
      key: 'siteHeader',
      label: 'Bannière',
      section: CONTENT_SECTION,
      to: '/admin/entete',
      description: 'Choisir le titre, la couleur et les images affichés en haut du site.',
    });
  }
  if (permissions.menus) {
    items.push({
      key: 'menus',
      label: 'Menus',
      section: CONTENT_SECTION,
      to: '/admin/menus',
      description: 'Choisir les liens du menu principal et du pied de page du site.',
    });
  }
  if (permissions.blockTypes) {
    items.push({
      key: 'blockTypes',
      label: 'Types de blocs',
      section: CONTENT_SECTION,
      to: '/admin/types-de-blocs',
      description: 'Choisir les types de blocs que l’on peut ajouter aux pages et aux articles.',
    });
  }
  if (permissions.redirects) {
    items.push({
      key: 'redirects',
      label: 'Redirections',
      section: CONTENT_SECTION,
      to: '/admin/redirections',
      description:
        'Consulter, créer, modifier ou supprimer les anciennes adresses qui renvoient vers une page.',
    });
  }
  if (permissions.users) {
    items.push({
      key: 'users',
      label: 'Utilisateurs',
      section: ACCESS_SECTION,
      to: '/admin/utilisateurs',
      description: 'Rechercher des comptes, attribuer des rôles ou supprimer un compte.',
    });
  }
  if (permissions.invitations) {
    items.push({
      key: 'invitations',
      label: 'Invitations',
      section: ACCESS_SECTION,
      to: '/admin/invitations',
      description: 'Inviter de nouvelles personnes à créer un compte.',
    });
  }
  if (permissions.scopes) {
    items.push({
      key: 'scopes',
      label: 'Périmètres',
      section: ACCESS_SECTION,
      to: '/admin/perimetres',
      description: 'Créer et organiser les périmètres qui regroupent les contenus.',
    });
  }
  return items;
}
