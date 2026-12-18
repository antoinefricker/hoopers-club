import { roleRank } from '@hoopers-club/core/access/rules';
import type { Role } from '@hoopers-club/core/access/types';

import { GLOBAL_SCOPE } from './assignment-choices';
import { parseAssignmentValue } from './roles';

/** How an existing assignment relates to a new one, when they do not stand for the same thing. */
export type Overlap = {
  /** The `role:scope` value of the existing assignment. */
  value: string;
  /**
   * `covers-new`: the existing assignment already gives everything the new one would.
   * `covered-by-new`: the new assignment gives everything the existing one gives, and more.
   */
  relation: 'covers-new' | 'covered-by-new';
};

type Pair = { role: Role; scope: string };

function pairOf(value: string): Pair | null {
  const parsed = parseAssignmentValue(value);
  if (!parsed) return null;
  return { role: parsed.role as Role, scope: parsed.scopeId ?? GLOBAL_SCOPE };
}

/**
 * Whether `a` gives everything `b` gives. The effective role on a piece of content is the highest
 * one among the global assignments and those of its scope, so `a` covers `b` when its role is at
 * least as high and its scope contains the scope of `b`: « global » contains every scope, a scope
 * contains only itself.
 */
function covers(a: Pair, b: Pair): boolean {
  return roleRank(a.role) >= roleRank(b.role) && (a.scope === GLOBAL_SCOPE || a.scope === b.scope);
}

/**
 * The existing assignments that cover the new one or that the new one covers. The same pair twice
 * is not an overlap, it is a duplicate, which the editor refuses on its own.
 */
export function findOverlaps(existing: readonly string[], added: string): Overlap[] {
  const next = pairOf(added);
  if (!next) return [];
  return existing.flatMap((value): Overlap[] => {
    const current = pairOf(value);
    if (!current || value === added) return [];
    if (covers(current, next)) return [{ value, relation: 'covers-new' }];
    if (covers(next, current)) return [{ value, relation: 'covered-by-new' }];
    return [];
  });
}
