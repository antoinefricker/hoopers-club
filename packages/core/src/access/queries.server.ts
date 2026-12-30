import { type Database, schema } from '@hoopers-club/db';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';

import { canInviteWith, canManageInvitation, roleRank } from './rules';
import { hashToken } from './tokens';
import {
  type Actor,
  type AssignableRole,
  type Assignment,
  defaultSortDirection,
  type InvitationSort,
  type SortDirection,
} from './types';

const {
  user,
  roleAssignments,
  scopes,
  invitations,
  invitationAssignments,
  imageScopes,
  layoutBlockTypes,
  pageScopes,
} = schema;

/** What the queries need from the database: a client or a transaction. */
export type Executor = Pick<Database, 'select' | 'insert' | 'update' | 'delete' | 'execute'>;

export const DEFAULT_PAGE_SIZE = 20;

/** The assignments of a user, without the details the administration shows. */
export async function getAssignments(db: Executor, userId: string): Promise<Assignment[]> {
  return db
    .select({ role: roleAssignments.role, scopeId: roleAssignments.scopeId })
    .from(roleAssignments)
    .where(eq(roleAssignments.userId, userId));
}

/** The user as the access rules see them, or null when the account does not exist. */
export async function getActor(db: Executor, userId: string): Promise<Actor | null> {
  const [found] = await db.select({ id: user.id }).from(user).where(eq(user.id, userId));
  if (!found) return null;
  return { userId, assignments: await getAssignments(db, userId) };
}

export type AssignmentDetails = {
  id: string;
  role: Assignment['role'];
  scopeId: string | null;
  scopeLabel: string | null;
};

export type UserSummary = {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  assignments: AssignmentDetails[];
};

/** A user with their bio, for the screens that edit it. */
export type UserDetails = UserSummary & { bio: string | null };

async function assignmentsOf(db: Executor, userIds: string[]) {
  if (userIds.length === 0) return new Map<string, AssignmentDetails[]>();

  const rows = await db
    .select({
      id: roleAssignments.id,
      userId: roleAssignments.userId,
      role: roleAssignments.role,
      scopeId: roleAssignments.scopeId,
      scopeLabel: scopes.label,
    })
    .from(roleAssignments)
    .leftJoin(scopes, eq(scopes.id, roleAssignments.scopeId))
    .where(inArray(roleAssignments.userId, userIds));
  // Highest role first; at the same role, a global assignment above a scoped one, then by scope label.
  rows.sort(
    (a, b) =>
      roleRank(b.role) - roleRank(a.role) ||
      Number(a.scopeId !== null) - Number(b.scopeId !== null) ||
      (a.scopeLabel ?? '').localeCompare(b.scopeLabel ?? '', 'fr'),
  );

  const byUser = new Map<string, AssignmentDetails[]>();
  for (const { userId, ...assignment } of rows) {
    byUser.set(userId, [...(byUser.get(userId) ?? []), assignment]);
  }
  return byUser;
}

/** One user with their assignments, or null. */
export async function getUser(db: Executor, userId: string): Promise<UserDetails | null> {
  const [found] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      bio: user.bio,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(eq(user.id, userId));
  if (!found) return null;
  const assignments = (await assignmentsOf(db, [userId])).get(userId) ?? [];
  return { ...found, assignments };
}

export type ListUsersOptions = {
  /** Matches the name or the email, partially and whatever the case. */
  query?: string;
  /** Keeps the users who hold this role. */
  role?: AssignableRole;
  /** Keeps the users who hold an assignment on this scope id, or a global one with `'global'`. */
  scope?: string;
  /** 1-based. */
  page?: number;
  pageSize?: number;
};

export type UsersPage = {
  users: UserSummary[];
  total: number;
  page: number;
  pageSize: number;
};

/** Escapes the characters that mean something in a LIKE pattern. */
export function likePattern(query: string) {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`;
}

/** Users ordered by name, with their assignments, filtered by a search and paged. */
export async function listUsers(db: Executor, options: ListUsersOptions = {}): Promise<UsersPage> {
  const pageSize = Math.max(1, Math.floor(options.pageSize ?? DEFAULT_PAGE_SIZE));
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const query = options.query?.trim();
  const search = query
    ? or(ilike(user.name, likePattern(query)), ilike(user.email, likePattern(query)))
    : undefined;
  // The role and the scope must be met by the same assignment, so they share one subquery.
  const assignmentFilter =
    options.role || options.scope
      ? exists(
          db
            .select({ one: sql`1` })
            .from(roleAssignments)
            .where(
              and(
                eq(roleAssignments.userId, user.id),
                options.role ? eq(roleAssignments.role, options.role) : undefined,
                options.scope === 'global'
                  ? isNull(roleAssignments.scopeId)
                  : options.scope
                    ? eq(roleAssignments.scopeId, options.scope)
                    : undefined,
              ),
            ),
        )
      : undefined;
  const where = and(search, assignmentFilter);

  const [counted] = await db.select({ total: count() }).from(user).where(where);
  const total = counted?.total ?? 0;
  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email, createdAt: user.createdAt })
    .from(user)
    .where(where)
    .orderBy(sql`lower(${user.name})`, asc(user.email))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const assignments = await assignmentsOf(
    db,
    rows.map((row) => row.id),
  );
  return {
    users: rows.map((row) => ({ ...row, assignments: assignments.get(row.id) ?? [] })),
    total,
    page,
    pageSize,
  };
}

export type ScopeSummary = {
  id: string;
  /** The identifier, a slug. */
  name: string;
  /** The text shown to people. */
  label: string;
  createdAt: Date;
  /** What blocks the deletion of the scope. Posts will be added by a later plan. */
  assignmentCount: number;
  invitationCount: number;
  imageCount: number;
  blockTypeRuleCount: number;
  pageCount: number;
};

export type ListScopesPageOptions = {
  /** Keeps the scopes whose label or identifier contains this text, whatever the case. */
  query?: string;
  /** The page, from 1. */
  page?: number;
  pageSize?: number;
};

export type ScopesPage = {
  scopes: ScopeSummary[];
  total: number;
  page: number;
  pageSize: number;
};

function scopesMatching(query: string | undefined) {
  const text = query?.trim();
  return text
    ? or(ilike(scopes.label, likePattern(text)), ilike(scopes.name, likePattern(text)))
    : undefined;
}

/** The scopes with their counters, ordered by label, as a query that can still be paged. */
function scopeSummaries(db: Executor, where: SQL | undefined) {
  // Joins keep the column names qualified, which a correlated subquery written in `sql` would not.
  return db
    .select({
      id: scopes.id,
      name: scopes.name,
      label: scopes.label,
      createdAt: scopes.createdAt,
      assignmentCount: sql<number>`count(distinct ${roleAssignments.id})::int`,
      invitationCount: sql<number>`(count(distinct ${invitations.id}) filter (where ${invitations.acceptedAt} is null))::int`,
      imageCount: sql<number>`count(distinct ${imageScopes.imageId})::int`,
      blockTypeRuleCount: sql<number>`count(distinct ${layoutBlockTypes.id})::int`,
      pageCount: sql<number>`count(distinct ${pageScopes.pageId})::int`,
    })
    .from(scopes)
    .leftJoin(roleAssignments, eq(roleAssignments.scopeId, scopes.id))
    .leftJoin(invitationAssignments, eq(invitationAssignments.scopeId, scopes.id))
    .leftJoin(invitations, eq(invitations.id, invitationAssignments.invitationId))
    .leftJoin(imageScopes, eq(imageScopes.scopeId, scopes.id))
    .leftJoin(layoutBlockTypes, eq(layoutBlockTypes.scopeId, scopes.id))
    .leftJoin(pageScopes, eq(pageScopes.scopeId, scopes.id))
    .where(where)
    .groupBy(scopes.id)
    .orderBy(sql`lower(${scopes.label})`, asc(scopes.id));
}

/**
 * Every scope ordered by label, with how many assignments, pending invitations, images, block type
 * rules and pages use each.
 */
export async function listScopes(db: Executor): Promise<ScopeSummary[]> {
  return scopeSummaries(db, undefined);
}

/**
 * The same scopes as `listScopes`, filtered by a search on the label or the identifier and paged
 * (20 by default), with the total found.
 */
export async function listScopesPage(
  db: Executor,
  options: ListScopesPageOptions = {},
): Promise<ScopesPage> {
  const pageSize = Math.max(1, Math.floor(options.pageSize ?? DEFAULT_PAGE_SIZE));
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const where = scopesMatching(options.query);

  const [counted] = await db.select({ total: count() }).from(scopes).where(where);
  const rows = await scopeSummaries(db, where)
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { scopes: rows, total: counted?.total ?? 0, page, pageSize };
}

/** How many global admins exist. */
export async function countAdmins(db: Executor): Promise<number> {
  const [counted] = await db
    .select({ total: count() })
    .from(roleAssignments)
    .where(and(eq(roleAssignments.role, 'admin'), isNull(roleAssignments.scopeId)));
  return counted?.total ?? 0;
}

/** Whether the user is the only global admin left. */
export async function isLastAdmin(db: Executor, userId: string): Promise<boolean> {
  const held = await getAssignments(db, userId);
  if (!held.some((assignment) => assignment.role === 'admin' && assignment.scopeId === null)) {
    return false;
  }
  return (await countAdmins(db)) <= 1;
}

/** One role an invitation gives, with the label of its scope for display. */
export type InvitationAssignmentDetails = Assignment & { scopeLabel: string | null };

export type InvitationSummary = {
  id: string;
  email: string;
  /** What the invitation gives, highest role first. Empty means a plain viewer. */
  assignments: InvitationAssignmentDetails[];
  invitedBy: string | null;
  inviterName: string | null;
  expiresAt: Date;
  createdAt: Date;
  /** `expired` invitations still hold their address: they must be resent or revoked. */
  status: 'pending' | 'expired';
};

const invitationColumns = {
  id: invitations.id,
  email: invitations.email,
  invitedBy: invitations.invitedBy,
  inviterName: user.name,
  expiresAt: invitations.expiresAt,
  createdAt: invitations.createdAt,
};

/** The assignments of invitations, by invitation id: highest role first, then by scope label. */
async function invitationAssignmentsOf(db: Executor, invitationIds: string[]) {
  const byInvitation = new Map<string, InvitationAssignmentDetails[]>();
  if (invitationIds.length === 0) return byInvitation;

  const rows = await db
    .select({
      invitationId: invitationAssignments.invitationId,
      role: invitationAssignments.role,
      scopeId: invitationAssignments.scopeId,
      scopeLabel: scopes.label,
    })
    .from(invitationAssignments)
    .leftJoin(scopes, eq(scopes.id, invitationAssignments.scopeId))
    .where(inArray(invitationAssignments.invitationId, invitationIds));
  rows.sort(
    (a, b) =>
      roleRank(b.role) - roleRank(a.role) ||
      (a.scopeLabel ?? '').localeCompare(b.scopeLabel ?? '', 'fr'),
  );
  for (const { invitationId, ...assignment } of rows) {
    byInvitation.set(invitationId, [...(byInvitation.get(invitationId) ?? []), assignment]);
  }
  return byInvitation;
}

/** The assignments an invitation gives, without the display details. */
export async function getInvitationAssignments(
  db: Executor,
  invitationId: string,
): Promise<Assignment[]> {
  const found = (await invitationAssignmentsOf(db, [invitationId])).get(invitationId) ?? [];
  return found.map(({ role, scopeId }) => ({ role, scopeId }));
}

type InvitationRow = Omit<InvitationSummary, 'status' | 'assignments'>;

function withStatus(
  row: InvitationRow,
  assignments: InvitationAssignmentDetails[],
  now: Date,
): InvitationSummary {
  return {
    ...row,
    assignments,
    status: row.expiresAt.getTime() > now.getTime() ? 'pending' : 'expired',
  };
}

/** The `order by` of the list: a missing sender goes last, whatever the direction. */
function invitationOrder(sort: InvitationSort = 'expiration', direction?: SortDirection) {
  const column =
    sort === 'email'
      ? sql`lower(${invitations.email})`
      : sort === 'inviter'
        ? sql`lower(${user.name})`
        : sql`${invitations.expiresAt}`;
  return (direction ?? defaultSortDirection(sort)) === 'asc'
    ? sql`${column} asc nulls last`
    : sql`${column} desc nulls last`;
}

export type ListInvitationsOptions = {
  /** Matches the email, partially and whatever the case. */
  query?: string;
  /** Keeps the invitations that give this role. */
  role?: AssignableRole;
  /** Keeps the invitations that give a role on this scope id, or a global one with `'global'`. */
  scope?: string;
  /** The column to sort by. Latest expiry first by default. */
  sort?: InvitationSort;
  /** Defaults to the natural one of the column: see `defaultSortDirection`. */
  direction?: SortDirection;
  /** 1-based. */
  page?: number;
  pageSize?: number;
  now?: Date;
};

export type InvitationsPage = {
  invitations: InvitationSummary[];
  /** How many invitations this user may manage, over all the pages. */
  total: number;
  page: number;
  pageSize: number;
};

/**
 * The invitations that are not accepted yet and that this user may manage, by default latest expiry first
 * (so the newest or the most recently resent first), and paged:
 * a global manager sees them all, a scoped manager the ones they sent and the ones on their scopes.
 * What a person may manage is decided by the access rules, not by SQL, so the rows are filtered
 * before they are paged.
 */
export async function listInvitations(
  db: Executor,
  actorId: string,
  options: ListInvitationsOptions = {},
): Promise<InvitationsPage> {
  const now = options.now ?? new Date();
  const pageSize = Math.max(1, Math.floor(options.pageSize ?? DEFAULT_PAGE_SIZE));
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const actor = await getActor(db, actorId);
  if (!actor) return { invitations: [], total: 0, page, pageSize };
  const query = options.query?.trim();
  const { role, scope } = options;

  const rows = await db
    .select(invitationColumns)
    .from(invitations)
    .leftJoin(user, eq(user.id, invitations.invitedBy))
    .where(
      and(
        isNull(invitations.acceptedAt),
        query ? ilike(invitations.email, likePattern(query)) : undefined,
      ),
    )
    .orderBy(invitationOrder(options.sort, options.direction), desc(invitations.createdAt));
  const assignmentsById = await invitationAssignmentsOf(
    db,
    rows.map((row) => row.id),
  );

  // The role and the scope must be met by the same assignment.
  const matchesFilters = (assignments: readonly Assignment[]) =>
    !(role || scope) ||
    assignments.some(
      (assignment) =>
        (!role || assignment.role === role) &&
        (!scope ||
          (scope === 'global' ? assignment.scopeId === null : assignment.scopeId === scope)),
    );
  const manageable = rows.filter((row) => {
    const assignments = assignmentsById.get(row.id) ?? [];
    return (
      matchesFilters(assignments) &&
      canManageInvitation(actor, { invitedBy: row.invitedBy, assignments }).allowed
    );
  });
  return {
    invitations: manageable
      .slice((page - 1) * pageSize, page * pageSize)
      .map((row) => withStatus(row, assignmentsById.get(row.id) ?? [], now)),
    total: manageable.length,
    page,
    pageSize,
  };
}

/**
 * The ids of the expired invitations this actor may manage, over every page and whatever the
 * search or the filters of the list. An expired invitation still holds its address until it is
 * resent or deleted.
 */
export async function expiredInvitationIdsManagedBy(
  db: Executor,
  actor: Actor,
  now = new Date(),
): Promise<string[]> {
  const rows = await db
    .select({ id: invitations.id, invitedBy: invitations.invitedBy })
    .from(invitations)
    .where(and(isNull(invitations.acceptedAt), lte(invitations.expiresAt, now)));
  const assignmentsById = await invitationAssignmentsOf(
    db,
    rows.map((row) => row.id),
  );
  return rows
    .filter(
      (row) =>
        canManageInvitation(actor, {
          invitedBy: row.invitedBy,
          assignments: assignmentsById.get(row.id) ?? [],
        }).allowed,
    )
    .map((row) => row.id);
}

/** How many expired invitations this user may delete at once. */
export async function countExpiredInvitations(
  db: Executor,
  actorId: string,
  now = new Date(),
): Promise<number> {
  const actor = await getActor(db, actorId);
  if (!actor) return 0;
  return (await expiredInvitationIdsManagedBy(db, actor, now)).length;
}

/**
 * What the acceptance page shows for a token, or null when the link is unknown, used, expired,
 * revoked, or when its sender can no longer grant what it offers (the same answer for all of them).
 */
export async function findInvitationByToken(
  db: Executor,
  token: string,
  now = new Date(),
): Promise<InvitationSummary | null> {
  const [row] = await db
    .select(invitationColumns)
    .from(invitations)
    .leftJoin(user, eq(user.id, invitations.invitedBy))
    .where(and(eq(invitations.tokenHash, hashToken(token)), isNull(invitations.acceptedAt)));
  if (!row || row.expiresAt.getTime() <= now.getTime()) return null;
  const assignments = (await invitationAssignmentsOf(db, [row.id])).get(row.id) ?? [];
  if (!(await senderCanStillInvite(db, { invitedBy: row.invitedBy, assignments }))) return null;
  return withStatus(row, assignments, now);
}

/** Whether the person who sent an invitation may still grant everything it offers. */
export async function senderCanStillInvite(
  db: Executor,
  invitation: { invitedBy: string | null; assignments: readonly Assignment[] },
): Promise<boolean> {
  if (invitation.invitedBy === null) return false;
  const sender = await getActor(db, invitation.invitedBy);
  if (!sender) return false;
  return canInviteWith(sender, invitation.assignments).allowed;
}
