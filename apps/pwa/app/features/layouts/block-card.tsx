import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Actor, Role } from '@hoopers-club/core/access/types';
import { Trash2 } from 'lucide-react';
import { type ReactElement, useId } from 'react';

import { TreeDragHandle } from '~/components/sortable-tree/tree-row';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Label } from '~/components/ui/label';
import { NativeSelect } from '~/components/ui/native-select';

import { audienceLabel } from '../pages/publication';
import { BlockTypeLabel } from './block-type-label';
import { blockUi } from './block-ui';
import { type EditorBlock, isLocked } from './editor-state';
import { SHIFT_TRANSITION, shiftTransition } from './shift-transition';

type BlockCardProps = {
  block: EditorBlock;
  /** From 0. */
  index: number;
  actor: Actor;
  /** The roles the person may restrict a block to. */
  roles: Role[];
  onChange(data: unknown): void;
  onMinRole(minRole: Role): void;
  onRemove(): void;
  /** No animation at all: the blocks jump to their place, as during a move with the keyboard. */
  instant?: boolean;
};

/**
 * One block of the layout: a handle to drag it (with the pointer or the keyboard), its
 * visibility, and its editor. A locked block (above the person's role) shows none of its content
 * and can only be moved.
 */
export function BlockCard({
  block,
  index,
  actor,
  roles,
  onChange,
  onMinRole,
  onRemove,
  instant = false,
}: BlockCardProps): ReactElement {
  const selectId = useId();
  const sortable = useSortable({ id: block.id, transition: instant ? null : SHIFT_TRANSITION });
  const { setNodeRef, transform, transition, isDragging } = sortable;
  const ui = blockUi[block.type];
  const label = ui?.label ?? block.type;
  const lockedBlock = isLocked(block);

  return (
    <li
      ref={setNodeRef}
      aria-label={`Bloc ${index + 1} : ${label}`}
      style={{
        transform: CSS.Translate.toString(transform),
        // The block taken follows the page when it scrolls: no animation, or it lags behind.
        transition: isDragging || instant ? undefined : shiftTransition(transition, transform),
      }}
      className={`grid gap-3 rounded-lg border bg-card p-3 ${isDragging ? 'z-10 opacity-80 shadow-lg' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <TreeDragHandle row={sortable} label={`Déplacer le bloc ${index + 1}`} />
        <span className="font-medium">
          <BlockTypeLabel type={block.type} />
        </span>
        {lockedBlock && <Badge variant="secondary">Bloc réservé</Badge>}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {!lockedBlock && (
            <div className="mr-2 flex items-center gap-2">
              <Label htmlFor={selectId}>Visible par</Label>
              <NativeSelect
                id={selectId}
                size="sm"
                value={block.minRole}
                onChange={(event) => onMinRole(event.target.value as Role)}
              >
                {roles.map((role) => (
                  <option key={role} value={role}>
                    {audienceLabel(role)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          {!lockedBlock && (
            <Button
              type="button"
              size="icon-sm"
              variant="destructive"
              title="Supprimer le bloc"
              aria-label="Supprimer le bloc"
              onClick={onRemove}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {lockedBlock ? (
        <p className="text-sm text-muted-foreground">
          Ce bloc est réservé à un rôle supérieur au vôtre : vous pouvez le déplacer, pas le
          modifier.
        </p>
      ) : (
        <>
          {ui ? (
            <ui.Editor
              data={block.data}
              onChange={onChange}
              blockMinRole={block.minRole}
              actor={actor}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              Ce type de bloc ne peut pas être modifié.
            </p>
          )}
        </>
      )}
    </li>
  );
}
