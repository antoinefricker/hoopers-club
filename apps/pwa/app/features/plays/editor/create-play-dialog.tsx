import type { CourtExtent, Play } from '@hoopers-club/core/plays/engine/index';
import { useState } from 'react';

import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';
import { Label } from '~/components/ui/label';
import { RadioGroup, RadioGroupItem } from '~/components/ui/radio-group';

import type { LineupKind } from './lineups';
import { useEditorContext } from './use-editor-context';

type CreatePlayDialogProps = {
  opened: boolean;
  onClose: () => void;
  /** For a system that is being created: nothing is open, so nothing is about to be replaced. */
  hideDiscardWarning?: boolean;
};

/**
 * Which courts the dialog offers, and what each one means to the model.
 *
 * NBA floors are representable — `Play.court` carries them and the geometry draws them — but a
 * dialog with four courts in it asks a question nobody has yet needed answered.
 */
const COURTS: Record<string, { court: Play['court']; extent: CourtExtent }> = {
  'fiba-full': { court: 'fiba', extent: 'full' },
  'fiba-half': { court: 'fiba', extent: 'half' },
};

const COURT_LABELS: Record<string, string> = {
  'fiba-full': 'Terrain FIBA entier',
  'fiba-half': 'Demi-terrain FIBA',
};

// In the order the dialog lists them: the smallest placement first.
const LINEUP_LABELS: Record<LineupKind, string> = {
  empty: 'Vide',
  threeOnThree: '3 contre 3',
  fiveOnFive: '5 contre 5',
};

/**
 * Starts the drawing again: the court, and who is standing on it. The system keeps its name.
 *
 * Submitting it is a deliberate enough act that a second dialog in front of it would only be in
 * the way, so it is also the confirmation for discarding the drawing that is open.
 */
export function CreatePlayDialog({
  opened,
  onClose,
  hideDiscardWarning = false,
}: CreatePlayDialogProps) {
  const { play, createPlay } = useEditorContext();
  const [courtKey, setCourtKey] = useState(`${play.court}-${play.extent ?? 'full'}`);
  const [lineup, setLineup] = useState<LineupKind>('empty');

  const submit = () => {
    const choice = COURTS[courtKey] ?? COURTS['fiba-full'];
    if (choice === undefined) return;
    createPlay({ name: play.name, court: choice.court, extent: choice.extent, lineup });
    onClose();
  };

  return (
    <Dialog open={opened} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {hideDiscardWarning ? 'Nouveau système' : 'Réinitialiser le dessin'}
          </DialogTitle>
          <DialogDescription>
            {hideDiscardWarning
              ? 'Choisissez le terrain et le placement de départ du dessin.'
              : 'Le dessin ouvert, avec toutes ses variantes, sera remplacé. Le système garde son nom.'}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Terrain</legend>
            <RadioGroup value={courtKey} onValueChange={setCourtKey}>
              {Object.keys(COURTS).map((key) => (
                <div key={key} className="flex items-center gap-2">
                  <RadioGroupItem id={`court-${key}`} value={key} />
                  <Label htmlFor={`court-${key}`}>{COURT_LABELS[key]}</Label>
                </div>
              ))}
            </RadioGroup>
          </fieldset>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Placement de départ</legend>
            <RadioGroup value={lineup} onValueChange={(value) => setLineup(value as LineupKind)}>
              {(Object.keys(LINEUP_LABELS) as LineupKind[]).map((key) => (
                <div key={key} className="flex items-center gap-2">
                  <RadioGroupItem id={`lineup-${key}`} value={key} />
                  <Label htmlFor={`lineup-${key}`}>{LINEUP_LABELS[key]}</Label>
                </div>
              ))}
            </RadioGroup>
          </fieldset>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button type="button" onClick={submit}>
            {hideDiscardWarning ? 'Créer le dessin' : 'Réinitialiser'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
