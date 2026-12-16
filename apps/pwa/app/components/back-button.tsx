import { ChevronLeft } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { Button } from '~/components/ui/button';

type BackButtonProps = {
  /** The list the person came from. */
  to: string;
};

/**
 * The way back to the list from a screen that edits one item on its own page: a large icon
 * button placed before the title. The label is for screen readers and the tooltip.
 */
export function BackButton({ to }: BackButtonProps): ReactElement {
  return (
    <Button asChild variant="outline" size="icon-lg">
      <Link to={to} aria-label="Retour à la liste" title="Retour à la liste">
        <ChevronLeft className="size-6" aria-hidden="true" />
      </Link>
    </Button>
  );
}
