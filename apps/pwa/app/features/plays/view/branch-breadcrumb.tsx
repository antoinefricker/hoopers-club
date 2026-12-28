import { branchPathOf, type Play } from '@hoopers-club/core/plays/engine/index';
import { cn } from 'cn';
import { ChevronRight } from 'lucide-react';
import { Fragment, useMemo } from 'react';

import { useGoToBranch } from './use-go-to-branch';
import { usePlaybackContext } from './use-playback-context';

type BranchBreadcrumbProps = {
  play: Play;
};

/**
 * Where the variant on screen comes from: the base, then each variant down to the one being
 * watched. A token shows that variant and puts the playhead where it departs from its parent.
 */
export function BranchBreadcrumb({ play }: BranchBreadcrumbProps) {
  const { branchId } = usePlaybackContext();
  const goToBranch = useGoToBranch(play);
  const path = useMemo(() => branchPathOf(play, branchId), [play, branchId]);

  return (
    <nav aria-label="Variante affichée" className="min-w-0">
      <ol className="m-0 flex min-w-0 list-none flex-wrap items-center gap-1 p-0 text-sm">
        {path.map((entry, index) => {
          const current = index === path.length - 1;

          return (
            <Fragment key={entry.id}>
              {index > 0 && (
                <li aria-hidden="true" className="flex text-muted-foreground">
                  <ChevronRight className="size-3.5" />
                </li>
              )}
              <li className="min-w-0">
                <button
                  type="button"
                  aria-current={current ? 'true' : undefined}
                  title={`Aller au départ de ${entry.name}`}
                  onClick={() => goToBranch(entry.id)}
                  className={cn(
                    'max-w-48 truncate rounded-md px-2 py-1 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                    current ? 'font-medium' : 'text-muted-foreground',
                  )}
                >
                  {entry.name}
                </button>
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
