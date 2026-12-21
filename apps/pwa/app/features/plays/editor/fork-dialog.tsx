import type { BranchId } from '@hoopers-club/core/plays/engine/index';
import { resolveBranch } from '@hoopers-club/core/plays/engine/index';
import { useState } from 'react';

import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { NativeSelect, NativeSelectOption } from '~/components/ui/native-select';

import { usePlaybackContext } from '../view/use-playback-context';
import { useEditorContext } from './use-editor-context';

type ForkDialogProps = {
  parentBranchId: BranchId;
  onClose: () => void;
};

// Mounted fresh on every open (the parent renders it conditionally), so the fields start empty
// without a state reset inside an effect.
export function ForkDialog({ parentBranchId, onClose }: ForkDialogProps) {
  const { play, forkBranch } = useEditorContext();
  const { selectBranch, seek } = usePlaybackContext();
  // The steps visible on the parent, inherited ones included: the timeline resolves the chain.
  const steps = resolveBranch(play, parentBranchId).steps;
  const [stepId, setStepId] = useState<string>(steps[0]?.id ?? '');
  const [name, setName] = useState('');
  const trimmed = name.trim();
  const canCreate = stepId !== '' && trimmed !== '';

  const create = () => {
    const step = steps.find((s) => s.id === stepId);
    if (step === undefined || trimmed === '') return;

    const created = forkBranch(parentBranchId, step.id, trimmed);
    if (created !== null) {
      // The coach lands in what they just made, at the start of its replayed opening.
      selectBranch(created);
      seek(0);
    }
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Créer une variante</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          {steps.length === 0 && (
            <p className="text-sm">
              Cette variante n’a aucune étape à partir de laquelle bifurquer. Ajoutez d’abord une
              étape sur la frise.
            </p>
          )}
          <div className="grid gap-2">
            <Label htmlFor="fork-step">Bifurquer à partir de l’étape</Label>
            <NativeSelect
              id="fork-step"
              value={stepId}
              onChange={(event) => setStepId(event.currentTarget.value)}
              disabled={steps.length === 0}
              className="w-full"
            >
              {steps.map((step) => (
                <NativeSelectOption key={step.id} value={step.id}>
                  {step.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="fork-name">Nom de la variante</Label>
            <Input
              id="fork-name"
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button type="button" onClick={create} disabled={!canCreate}>
            Créer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
