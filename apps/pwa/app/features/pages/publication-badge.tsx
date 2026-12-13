import { cn } from 'cn';
import {
  CalendarArrowLeft,
  CalendarArrowRight,
  Check,
  FileX,
  type LucideIcon,
  NotebookPen,
} from 'lucide-react';
import type { ComponentProps } from 'react';

import { Badge } from '~/components/ui/badge';

import {
  PUBLICATION_STATE_LABELS,
  PUBLICATION_STATE_LABELS_MASCULINE,
  type PublicationState,
} from './publication';

/** Green for what is online, yellow for what is not online yet, red for what is no longer online. */
export const BADGE_VARIANT: Record<PublicationState, ComponentProps<typeof Badge>['variant']> = {
  published: 'success',
  scheduled: 'warning',
  draft: 'warning',
  withdrawn: 'destructive',
  expired: 'destructive',
};

/** The icon of each state, so that the states of the same color are told apart. */
export const STATE_ICON: Record<PublicationState, LucideIcon> = {
  published: Check,
  draft: NotebookPen,
  withdrawn: FileX,
  scheduled: CalendarArrowRight,
  expired: CalendarArrowLeft,
};

type PublicationBadgeProps = Omit<ComponentProps<typeof Badge>, 'variant' | 'children'> & {
  state: PublicationState;
  /** Only the icon, in a round badge. The label stays for screen readers and as a tooltip. */
  compact?: boolean;
  /** The labels agree with a masculine noun (an article). */
  masculine?: boolean;
};

/** The badge of a publication state, in full (icon and label) or compact (icon only). */
export function PublicationBadge({
  state,
  compact = false,
  masculine = false,
  className,
  ...props
}: PublicationBadgeProps) {
  const Icon = STATE_ICON[state];
  const label = (masculine ? PUBLICATION_STATE_LABELS_MASCULINE : PUBLICATION_STATE_LABELS)[state];

  return (
    <Badge
      variant={BADGE_VARIANT[state]}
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
