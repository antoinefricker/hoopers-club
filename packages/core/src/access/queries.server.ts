import { type Database, schema } from '@hoopers-club/db';
import { and, asc, count, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';

import type { Actor, Assignment } from './types';

const { user, roleAssignments, scopes, invitations } = schema;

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
  scopeName: string | null;
};

export type UserSummary = {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  assignments: AssignmentDetails[];
};

async function assignmentsOf(db: Executor, userIds: string[]) {
  if (userIds.length === 0) return new Map<string, AssignmentDetails[]>();

  const rows = await db
    .select({
      id: roleAssignments.id,
      userId: roleAssignments.userId,
      role: roleAssignments.role,
      scopeId: roleAssignments.scopeId,
      scopeName: scopes.name,
    })
    .from(roleAssignments)
    .leftJoin(scopes, eq(scopes.id, roleAssignments.scopeId))
    .where(inArray(roleAssignments.userId, userIds))
    .orderBy(asc(roleAssignments.role), asc(scopes.name));

  const byUser = new Map<string, AssignmentDetails[]>();
  for (const { userId, ...assignment } of rows) {
    byUser.set(userId, [...(byUser.get(userId) ?? []), assignment]);
  }
  return byUser;
}

/** One user with their assignments, or null. */
export async function getUser(db: Executor, userId: string): Promise<UserSummary | null> {
  const [found] = await db
    .select({ id: user.id, name: user.name, email: user.email, createdAt: user.createdAt })
    .from(user)
    .where(eq(user.id, userId));
  if (!found) return null;
  const assignments = (await assignmentsOf(db, [userId])).get(userId) ?? [];
  return { ...found, assignments };
}

export type ListUsersOptions = {
  /** Matches the name or the email, partially and whatever the case. */
  query?: string;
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
function likePattern(query: string) {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`;
}

/** Users ordered by name, with their assignments, filtered by a search and paged. */
export async function listUsers(db: Executor, options: ListUsersOptions = {}): Promise<UsersPage> {
  const pageSize = Math.max(1, Math.floor(options.pageSize ?? DEFAULT_PAGE_SIZE));
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const query = options.query?.trim();
  const where = query
    ? or(ilike(user.name, likePattern(query)), ilike(user.email, likePattern(query)))
    : undefined;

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
  name: string;
  createdAt: Date;
  /** What blocks the deletion of the scope. Content will be added by later plans. */
  assignmentCount: number;
  invitationCount: number;
};

/** Scopes ordered by name, with how many assignments and pending invitations use each. */
export async function listScopes(db: Executor): Promise<ScopeSummary[]> {
  // Joins keep the column names qualified, which a correlated subquery written in `sql` would not.
  return db
    .select({
      id: scopes.id,
      name: scopes.name,
      createdAt: scopes.createdAt,
      assignmentCount: sql<number>`count(distinct ${roleAssignments.id})::int`,
      invitationCount: sql<number>`(count(distinct ${invitations.id}) filter (where ${invitations.acceptedAt} is null))::int`,
    })
    .from(scopes)
    .leftJoin(roleAssignments, eq(roleAssignments.scopeId, scopes.id))
    .leftJoin(invitations, eq(invitations.scopeId, scopes.id))
    .groupBy(scopes.id)
    .orderBy(sql`lower(${scopes.name})`);
}

/** How many global admins exist. */
export async function countAdmins(db: Executor): Promise<number> {
  const [counted] = await db
    .select({ total: count() })
    .from(roleAssignments)
    .where(and(eq(roleAssignments.role, 'admin'), isNull(roleAssignments.scopeId)));
  return counted?.total ?? 0;
}
