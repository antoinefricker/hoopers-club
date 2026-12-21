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
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';

type RenamePlayerProps = {
  opened: boolean;
  /** The name the coach gave, empty when they have not named this player yet. */
  current: string;
  /** What the row shows when there is no name: offered as the field's placeholder. */
  fallback: string;
  onRename: (label: string) => void;
  onClose: () => void;
};

/**
 * Renames one player. Callers render it always and change its `key` on each open, so the field
 * starts from the player's current name every time without an effect writing state.
 *
 * Clearing the field is how a coach takes a name back: the mutation drops the property and the
 * row returns to the side and the number, which is why the placeholder shows exactly that.
 */
export function RenamePlayer({ opened, current, fallback, onRename, onClose }: RenamePlayerProps) {
  const [name, setName] = useState(current);

  const submit = () => {
    onRename(name);
    onClose();
  };

  return (
    <Dialog open={opened} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nommer ce joueur</DialogTitle>
          <DialogDescription>
            Laissez le champ vide pour revenir au camp et au numéro.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="player-name">Nom</Label>
          <Input
            id="player-name"
            placeholder={fallback}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            // Enter saves, as it would in any one-field form.
            onKeyDown={(event) => {
              if (event.key === 'Enter') submit();
            }}
            // The timeline sets user-select: none to stop a marker drag highlighting text, so the
            // field opts back in for its own.
            className="select-text"
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button type="button" onClick={submit}>
            Enregistrer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
