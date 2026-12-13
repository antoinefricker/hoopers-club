import { cn } from 'cn';
import { Bookmark, BookmarkOff } from 'lucide-react';
import type { ComponentProps } from 'react';

import { Badge } from '~/components/ui/badge';

/** What a person reads when content has no scope. */
export const NO_SCOPE_LABEL = 'Aucun périmètre';

type ScopeBadgeProps = Omit<ComponentProps<typeof Badge>, 'variant' | 'children'> & {
  /** The label of the scope, as a person reads it, or null when there is no scope. */
  label: string | null;
  /** Only the icon, in a round badge. The label stays for screen readers and as a tooltip. */
  compact?: boolean;
};

/**
 * The badge of a scope: grey, with a bookmark, in full (icon and label) or compact (icon only).
 * Without a scope it shows a crossed bookmark and "Aucun périmètre".
 */
export function ScopeBadge({ label, compact = false, className, ...props }: ScopeBadgeProps) {
  const text = label ?? NO_SCOPE_LABEL;
  const Icon = label === null ? BookmarkOff : Bookmark;

  return (
    <Badge
      variant="secondary"
      data-compact={compact || undefined}
      title={compact ? text : undefined}
      className={cn(compact && 'size-6 px-0', className)}
      {...props}
    >
      <Icon aria-hidden="true" />
      {compact ? <span className="sr-only">{text}</span> : text}
    </Badge>
  );
}
