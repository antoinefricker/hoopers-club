import type { BranchId, Play } from '@hoopers-club/core/plays/engine/index';
import { useState } from 'react';

import { Button } from '~/components/ui/button';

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
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    aria-label={`Bifurquer à partir de ${name}`}
                    onClick={() => setForkingFrom(id)}
                  >
                    Bifurquer
                  </Button>
                  {/* The root has no delete action at all, rather than one that fails on click. */}
                  {id !== play.rootBranchId && (
                    <Button
                      type="button"
                      size="xs"
                      variant="destructive"
                      aria-label={`Supprimer ${name}`}
                      onClick={() =>
                        setDeleting((d) => ({ target: id, opened: true, count: d.count + 1 }))
                      }
                    >
                      Supprimer
                    </Button>
                  )}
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
