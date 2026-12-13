import type { Role } from '@hoopers-club/core/access/types';
import { cn } from 'cn';
import { Eye, Globe, type LucideIcon, PencilLine, ShieldCheck, UserCog, Users } from 'lucide-react';
import type { ComponentProps } from 'react';

import { Badge } from '~/components/ui/badge';

import { ROLE_LABELS } from './roles';

/** The icon of each role, so that the roles, which share one color, are told apart. */
export const ROLE_ICON: Record<Role, LucideIcon> = {
  admin: ShieldCheck,
  manager: UserCog,
  editor: PencilLine,
  member: Users,
  viewer: Eye,
  public: Globe,
};

type RoleBadgeProps = Omit<ComponentProps<typeof Badge>, 'variant' | 'children'> & {
  level: Role;
  /** What the badge says, when it is not the name of the role (a level of visibility, say). */
  label?: string;
  /** Only the icon, in a round badge. The label stays for screen readers and as a tooltip. */
  compact?: boolean;
};

/** The badge of a role: blue, with the icon of the role, in full (icon and label) or compact. */
export function RoleBadge({
  level,
  label = ROLE_LABELS[level],
  compact = false,
  className,
  ...props
}: RoleBadgeProps) {
  const Icon = ROLE_ICON[level];

  return (
    <Badge
      variant="info"
      data-role={level}
      data-compact={compact || undefined}
      title={compact ? label : undefined}
      className={cn(compact && 'size-6 px-0', className)}
      {...props}
    >
      <Icon aria-hidden="true" />
      {compact ? <span className="sr-only">{label}</span> : label}
    </Badge>
  );
}
