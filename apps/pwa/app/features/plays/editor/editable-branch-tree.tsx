import type { BranchId, Play } from '@hoopers-club/core/plays/engine/index';
import { resolveBranch } from '@hoopers-club/core/plays/engine/index';
import { Split, Trash2 } from 'lucide-react';
import { type ComponentProps, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '~/components/ui/tooltip';

import { BranchTree } from '../view/branch-tree';
import { usePlaybackContext } from '../view/use-playback-context';
import { ConfirmDelete } from './confirm-delete';
import { ForkDialog } from './fork-dialog';
import { descendantsOf } from './mutations';
import { useEditorContext } from './use-editor-context';

type EditableBranchTreeProps = {
  play: Play;
  onBranchSelected?: () => void;
};

type BranchActionButtonProps = Omit<ComponentProps<typeof Button>, 'size' | 'children'> & {
  label: string;
  icon: typeof Split;
  /** When set, the button stays visible but cannot be used, and the tooltip tells why. */
  disabledReason?: string;
};

/**
 * An icon button of a branch row. Disabled, it keeps the pointer and the focus (`aria-disabled`
 * rather than `disabled`) so the tooltip can say why.
 */
function BranchActionButton({
  label,
  icon: Icon,
  disabledReason,
  onClick,
  className,
  ...props
}: BranchActionButtonProps) {
  if (disabledReason) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              {...props}
              type="button"
              size="icon-xs"
              aria-disabled="true"
              aria-label={label}
              className="cursor-not-allowed opacity-50"
              onClick={(event) => event.preventDefault()}
            >
              <Icon aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{disabledReason}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <Button
      {...props}
      type="button"
      size="icon-xs"
      aria-label={label}
      title={label}
      className={className}
      onClick={onClick}
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}

/** The branch tree with what authoring adds: fork a variant from a branch, and delete one. */
export function EditableBranchTree({ play, onBranchSelected }: EditableBranchTreeProps) {
  const { branchId, selectBranch, seek } = usePlaybackContext();
  const [forkingFrom, setForkingFrom] = useState<BranchId | null>(null);
  // The dialog stays mounted for its exit; `target` outlives the close so the body does not blank
  // mid-transition, and `count` re-keys it per open.
  const [deleting, setDeleting] = useState<{
    target: BranchId | null;
    opened: boolean;
    count: number;
  }>({ target: null, opened: false, count: 0 });
  const nameOf = (id: BranchId) => play.branches.find((b) => b.id === id)?.name ?? id;
  const { removeBranch, mode } = useEditorContext();

  const remove = (id: BranchId) => {
    // Deleting a branch deletes its descendants too. If the one on screen is among them, return
    // to the root rather than leave the playback context pointing at a branch that is gone.
    const doomed = [id, ...descendantsOf(play, id)];
    removeBranch(id);
    if (doomed.includes(branchId)) {
      selectBranch(play.rootBranchId);
      seek(0);
    }
  };

  // Says what goes with the branch: deleting one deletes everything forked from it.
  const deleteBody = () => {
    if (deleting.target === null) return null;
    const names = descendantsOf(play, deleting.target).map(nameOf);
    if (names.length === 0) return 'Cette variante sera supprimée.';

    return `Cette variante et celles qui en sont issues seront supprimées : ${names.join(', ')}.`;
  };

  return (
    <>
      <BranchTree
        play={play}
        onBranchSelected={onBranchSelected}
        actions={
          mode !== 'edit'
            ? undefined
            : (id, name) => (
                <>
                  <BranchActionButton
                    variant="ghost"
                    icon={Split}
                    label={`Bifurquer à partir de ${name}`}
                    disabledReason={
                      resolveBranch(play, id).steps.length === 0
                        ? 'Cette variante n’a aucune étape à partir de laquelle bifurquer. Ajoutez d’abord une étape sur la frise.'
                        : undefined
                    }
                    onClick={() => setForkingFrom(id)}
                  />
                  <BranchActionButton
                    variant="destructive"
                    icon={Trash2}
                    label={`Supprimer ${name}`}
                    disabledReason={
                      id === play.rootBranchId ? 'La base ne peut pas être supprimée.' : undefined
                    }
                    onClick={() =>
                      setDeleting((d) => ({ target: id, opened: true, count: d.count + 1 }))
                    }
                  />
                </>
              )
        }
      />
      <ConfirmDelete
        key={deleting.count}
        opened={deleting.opened}
        title={`Supprimer ${deleting.target === null ? '' : nameOf(deleting.target)} ?`}
        body={deleteBody()}
        confirmLabel="Supprimer"
        onConfirm={() => {
          if (deleting.target !== null) remove(deleting.target);
          setDeleting((d) => ({ ...d, opened: false }));
        }}
        onClose={() => setDeleting((d) => ({ ...d, opened: false }))}
      />
      {forkingFrom !== null && (
        <ForkDialog parentBranchId={forkingFrom} onClose={() => setForkingFrom(null)} />
      )}
    </>
  );
}
