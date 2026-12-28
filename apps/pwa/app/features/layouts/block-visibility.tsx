import type { Role } from '@hoopers-club/core/access/types';
import { Check } from 'lucide-react';
import type { ReactElement } from 'react';

import { Button } from '~/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';

import { ROLE_ICON } from '../access/role-badge';
import { audienceLabel } from '../pages/publication';

type BlockVisibilityProps = {
  value: Role;
  /** The roles the person may restrict the block to. */
  roles: Role[];
  onChange(minRole: Role): void;
};

/**
 * Who sees a block: an icon button showing the icon of the lowest role that does, which opens the
 * list of the roles the person may choose. Its name carries the current audience.
 */
export function BlockVisibility({ value, roles, onChange }: BlockVisibilityProps): ReactElement {
  const name = `Visible par : ${audienceLabel(value)}`;
  const CurrentIcon = ROLE_ICON[value];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="icon-sm" variant="outline" aria-label={name} title={name}>
          <CurrentIcon aria-hidden="true" />
        </Button>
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
