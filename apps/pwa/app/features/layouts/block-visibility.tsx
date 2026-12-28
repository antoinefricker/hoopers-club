import type { Role } from '@hoopers-club/core/access/types';
import { Check } from 'lucide-react';
import type { ReactElement } from 'react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';

import { ROLE_ICON, RoleBadge } from '../access/role-badge';
import { audienceLabel } from '../pages/publication';

type BlockVisibilityProps = {
  value: Role;
  /** The roles the person may restrict the block to. */
  roles: Role[];
  onChange(minRole: Role): void;
};

/**
 * Who sees a block: the compact badge of the lowest role that does, which opens the list of the
 * roles the person may choose. The badge is a button; its name carries the current audience.
 */
export function BlockVisibility({ value, roles, onChange }: BlockVisibilityProps): ReactElement {
  const name = `Visible par : ${audienceLabel(value)}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={name}
        title={name}
        className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <RoleBadge level={value} compact aria-hidden="true" title={undefined} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {roles.map((role) => {
          const Icon = ROLE_ICON[role];
          return (
            <DropdownMenuItem key={role} onSelect={() => onChange(role)}>
              <Icon aria-hidden="true" />
              {audienceLabel(role)}
              {role === value && <Check aria-hidden="true" className="ml-auto" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
