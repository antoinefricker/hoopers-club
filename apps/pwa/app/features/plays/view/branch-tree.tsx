import { type BranchId, branchPathOf, type Play } from '@hoopers-club/core/plays/engine/index';
import { cn } from 'cn';
import { type ReactNode, useMemo } from 'react';

import { type BranchNode, branchTreeData } from './branch-tree-data';
import { usePlaybackContext } from './use-playback-context';

type BranchTreeProps = {
  play: Play;
  /**
   * Called once a branch switch has gone through, so a container that hides the tree can close
   * itself on the choice. Not called when the branch picked is already the current one, since
   * nothing changed.
   */
  onBranchSelected?: () => void;
  /** What sits beside a branch, like the fork and delete buttons of the editor. */
  actions?: (branchId: BranchId, name: string) => ReactNode;
};

// The hierarchy is exposed as nested lists inside a nav, not role="tree": a tree role would
// promise roving tabindex and arrow-key navigation that this does not implement. The buttons
// activate on Enter and Space natively, which is what a branch switch needs.
/** The branches of a play as a tree, the one on screen marked, each one a button that shows it. */
export function BranchTree({ play, onBranchSelected, actions }: BranchTreeProps) {
  const { branchId, selectBranch, seek } = usePlaybackContext();
  const data = useMemo(() => branchTreeData(play), [play]);

  const select = (id: BranchId) => {
    if (id === branchId) return;
    selectBranch(id);
    // The playhead goes to where the variant departs from its parent, the step it forks from
    // (0 for the base). The shared opening before it is the parent's, so it is not what was picked.
    // Playback state is left alone: someone watching keeps watching.
    seek(branchPathOf(play, id).at(-1)?.start ?? 0);
    onBranchSelected?.();
  };

  const renderNodes = (nodes: BranchNode[], nested: boolean) => (
    <ul className={cn('m-0 list-none p-0', nested && 'pl-4')}>
      {nodes.map((node) => (
        <li key={node.value}>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-current={node.value === branchId ? 'true' : undefined}
              onClick={() => select(node.value)}
              className={cn(
                'flex-1 rounded-md px-2 py-1 text-left text-sm hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                node.value === branchId && 'bg-muted font-medium',
              )}
            >
              {node.label}
            </button>
            {actions?.(node.value, node.label)}
          </div>
          {node.children.length > 0 ? renderNodes(node.children, true) : null}
        </li>
      ))}
    </ul>
  );

  return <nav aria-label="Variantes du système">{renderNodes(data, false)}</nav>;
}
