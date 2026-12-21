// The demo set (plan 016), named once: the specs and the fixtures read it from here instead of
// repeating strings. The values are the ones of `packages/seed/data`; when the demo changes, the
// demo spec fails and this file follows.
import { LOCAL_ADMIN_PASSWORD } from '@hoopers-club/db/seed-admin';

/** Every account of the demo signs in with the local password. */
export const DEMO_PASSWORD = LOCAL_ADMIN_PASSWORD;

export const DEMO = {
  siteTitle: 'Hoopers Club',
  headerColor: 'rgb(3, 3, 3)',
  /** The demo accounts, from the base seed and from `accounts.json`. */
  accounts: {
    admin: { email: 'admin@hoopers-club.local', password: DEMO_PASSWORD },
    manager: { email: 'manager@hoopers-club.local', password: DEMO_PASSWORD },
    editor: { email: 'editor@hoopers-club.local', password: DEMO_PASSWORD },
    member: { email: 'member@hoopers-club.local', password: DEMO_PASSWORD },
    coachSm1: { email: 'coach-sm1@hoopers-club.local', password: DEMO_PASSWORD },
    coachSf1: { email: 'coach-sf1@hoopers-club.local', password: DEMO_PASSWORD },
    youthManager: { email: 'resp-jeunes@hoopers-club.local', password: DEMO_PASSWORD },
  },
  /** The pending invitation. */
  invitedEmail: 'nouveau-coach@hoopers-club.local',
  scopes: { sm1: '2026-sm1', sf1: '2026-sf1', u13: '2026-u13-m', coaches: '2026-coachs' },
  /**
   * The main and the footer menus, as a visitor sees them: the members page and the account page
   * are left out until somebody signs in.
   */
  menus: {
    main: ['Accueil', 'Le club', 'Nos équipes', 'Blog', 'Contact', 'Connexion'],
    footer: ['Dernière soirée', 'Contact', 'Mentions légales', 'FFBB', 'Connexion'],
  },
  /** What a member sees in the main menu besides the visitor's items. */
  memberMenuItems: ['Espace membres', 'Mon compte'],
  pages: {
    home: { path: '/', title: 'Accueil' },
    club: { path: '/le-club', title: 'Le club' },
    sm1: { path: '/nos-equipes/senior-masculins-1', title: 'Senior masculins 1' },
    sf1: { path: '/nos-equipes/senior-feminines', title: 'Senior féminines' },
    members: { path: '/espace-membres', title: 'Espace membres' },
    coaches: { path: '/coin-des-coachs', title: 'Coin des coachs' },
    systems: { path: '/coin-des-coachs/systemes', title: 'Systèmes' },
    /** The old address of the systems page, which was moved under the coaches' page. */
    systemsOldPath: '/systemes',
    draft: { path: '/saison-2027-2028', title: 'Saison 2027-2028' },
    withdrawn: { path: '/tournoi-de-noel-2025', title: 'Tournoi de Noël 2025' },
    scheduled: { path: '/tournoi-de-printemps', title: 'Tournoi de printemps' },
    expired: { path: '/stage-de-noel', title: 'Stage de Noël' },
  },
  /** The demo posts: the ones a visitor reads, and the ones that must stay hidden from them. */
  posts: {
    published: { slug: 'victoire-u13', title: 'Victoire des U13 face à Blainville' },
    withMenu: { slug: 'soiree-conviviale', title: 'Une soirée conviviale réussie' },
    members: { slug: 'informations-membres', title: 'Informations aux membres' },
    draft: { slug: 'calendrier-saison-2027-2028', title: 'Calendrier de la saison 2027-2028' },
    withdrawn: { slug: 'stage-de-noel-annule', title: 'Stage de Noël annulé' },
    scheduled: { slug: 'tournoi-de-noel-2027', title: 'Tournoi de Noël 2027 : inscriptions' },
    expired: { slug: 'tournoi-de-noel-2025', title: 'Retour sur le tournoi de Noël 2025' },
  },
  /** Blocks of the members page: a public one and one for managers and above. */
  blocks: {
    membersPublic: 'Le calendrier des soirées du club.',
    membersManagers: 'Réservé aux gestionnaires',
  },
} as const;
