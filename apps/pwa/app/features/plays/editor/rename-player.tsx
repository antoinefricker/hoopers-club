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
  /** What is renamed: a player (the default) or a ball, which the dialog names as such. */
  kind?: 'player' | 'ball';
  opened: boolean;
  /** The name the coach gave, empty when they have not named this player yet. */
  current: string;
  /** What the row shows when there is no name: offered as the field's placeholder. */
  fallback: string;
  onRename: (label: string) => void;
  onClose: () => void;
};

// The words that change with what is renamed. A ball falls back to its number, a player to the
// side and the number.
const COPY = {
  player: {
    title: 'Nommer ce joueur',
    description: 'Laissez le champ vide pour revenir au camp et au numéro.',
  },
  ball: {
    title: 'Renommer le ballon',
    description: 'Laissez le champ vide pour revenir au numéro du ballon.',
  },
} as const;

/**
 * Renames one player, or one ball: the two share the dialog, only its words differ. Callers
 * render it always and change its `key` on each open, so the field starts from the entity's
 * current name every time without an effect writing state.
 *
 * Clearing the field is how a coach takes a name back: the mutation drops the property and the
 * row returns to its default name (the side and the number for a player, « Ballon N » for a
 * ball), which is why the placeholder shows exactly that.
 */
export function RenamePlayer({
  kind = 'player',
  opened,
  current,
  fallback,
  onRename,
  onClose,
}: RenamePlayerProps) {
  const [name, setName] = useState(current);
  const copy = COPY[kind];

  const submit = () => {
    onRename(name);
    onClose();
  };

  return (
    <Dialog open={opened} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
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
          <Button type="button" variant="accent" onClick={submit}>
            Enregistrer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
