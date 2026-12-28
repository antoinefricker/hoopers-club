import type { Role } from '@hoopers-club/core/access/types';
import type { ReactElement } from 'react';

import { RoleBadge } from '../access/role-badge';

/** A role of the signed-in user, on one scope or global (`scope` is null). */
export type AccountRole = { role: Role; scope: string | null };

/**
 * The roles of the signed-in user as badges, the same as everywhere else: a global role is light
 * blue, a role held on a scope is light grey and names the scope.
 */
export function AccountRoles({ roles }: { roles: AccountRole[] }): ReactElement {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {roles.map(({ role, scope }) => (
        <RoleBadge key={`${role}:${scope ?? ''}`} level={role} scope={scope} />
      ))}
    </div>
  );
}
