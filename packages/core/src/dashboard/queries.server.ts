// The figures shown on the cards of the administration dashboard. Each one counts what the actor
// would see in the list of that section, by calling the same reads, so a card and its list agree.
import { schema } from '@hoopers-club/db';
import { count } from 'drizzle-orm';

import { type Executor, listInvitations } from '../access/queries.server';
import type { Actor } from '../access/types';
import { listImages } from '../media/queries.server';
import { listPageTree } from '../pages/queries.server';
import { countPostsForAdmin } from '../posts/queries.server';

const { user } = schema;

export const DASHBOARD_FIGURES = ['pages', 'posts', 'media', 'users', 'invitations'] as const;
export type DashboardFigure = (typeof DASHBOARD_FIGURES)[number];

/** The sections to count: the others are left out, so a card the actor does not get costs nothing. */
export type DashboardFiguresWanted = Record<DashboardFigure, boolean>;

export type DashboardFigures = Partial<Record<DashboardFigure, number>>;

/**
 * How many pages, posts, images, users and pending invitations the actor can reach, for the
 * sections they ask for. The counts run in parallel. The caller decides which sections the actor
 * may open: users and invitations are not filtered by role here beyond what their lists do.
 */
export async function countDashboardFigures(
  db: Executor,
  actor: Actor,
  wanted: DashboardFiguresWanted,
): Promise<DashboardFigures> {
  const counters: Record<DashboardFigure, () => Promise<number>> = {
    // Pages inherit their scope from their parents, which SQL cannot follow: the tree is read
    // whole, as the list of pages does.
    pages: async () => (await listPageTree(db, actor)).length,
    posts: () => countPostsForAdmin(db, actor),
    media: async () => (await listImages(db, actor, { pageSize: 1 })).total,
    users: async () => (await db.select({ total: count() }).from(user))[0]?.total ?? 0,
    invitations: async () => (await listInvitations(db, actor.userId, { pageSize: 1 })).total,
  };

  const figures = DASHBOARD_FIGURES.filter((figure) => wanted[figure]);
  const totals = await Promise.all(figures.map((figure) => counters[figure]()));
  return Object.fromEntries(figures.map((figure, index) => [figure, totals[index]]));
}
