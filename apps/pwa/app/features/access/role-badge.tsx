import type { Role } from '@hoopers-club/core/access/types';
import { cn } from 'cn';
import { Cog, Crown, Eye, Globe, type LucideIcon, Pen, UserRound } from 'lucide-react';
import type { ComponentProps } from 'react';

import { Badge } from '~/components/ui/badge';

import { ROLE_LABELS } from './roles';

/** The icon of each role, so that the roles, which share one color, are told apart. */
export const ROLE_ICON: Record<Role, LucideIcon> = {
  admin: Crown,
  manager: Cog,
  editor: Pen,
  member: UserRound,
  viewer: Eye,
  public: Globe,
};

type RoleBadgeProps = Omit<ComponentProps<typeof Badge>, 'variant' | 'children'> & {
  level: Role;
  /** What the badge says, when it is not the name of the role (a level of visibility, say). */
  label?: string;
  /**
   * The label of the scope the role is held on. A scoped role is light grey and says its scope
   * ("Éditeur · Jeunes"); without it, the role is global and light blue.
   */
  scope?: string | null;
  /**
   * Only the icon of the role, in a round badge; the name of the role stays for screen readers and
   * as a tooltip. On a scope, the scope is still written: the badge is no longer round.
   */
  compact?: boolean;
};

/**
 * The badge of a role, with the icon of the role, in full (icon and label) or compact.
 * A global role is light blue; a role held on a scope is light grey and names the scope.
 */
export function RoleBadge({
  level,
  label = ROLE_LABELS[level],
  scope = null,
  compact = false,
  className,
  ...props
}: RoleBadgeProps) {
  const Icon = ROLE_ICON[level];
  const text = scope === null ? label : `${label} · ${scope}`;

  return (
    <Badge
      variant={scope === null ? 'info' : 'secondary'}
      data-role={level}
      data-compact={compact || undefined}
      title={compact ? text : undefined}
      className={cn(compact && scope === null && 'size-6 px-0', className)}
      {...props}
    >
      <Icon aria-hidden="true" />
      {compact ? (
        scope === null ? (
          <span className="sr-only">{text}</span>
        ) : (
          <>
            <span className="sr-only">{label} · </span>
            {scope}
          </>
        )
      ) : (
        text
      )}
    </Badge>
  );
}
