import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Actor, Role } from '@hoopers-club/core/access/types';
import { GripVerticalIcon } from 'lucide-react';
import { type ReactElement, useId } from 'react';

import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Label } from '~/components/ui/label';
import { NativeSelect } from '~/components/ui/native-select';

import { visibilityLabel } from '../media/visibility';
import { blockUi } from './block-ui';
import { type EditorBlock, isLocked } from './editor-state';

type BlockCardProps = {
  block: EditorBlock;
  /** From 0. */
  index: number;
  total: number;
  actor: Actor;
  /** The roles the person may restrict a block to. */
  roles: Role[];
  onChange(data: unknown): void;
  onMinRole(minRole: Role): void;
  onMove(toIndex: number): void;
  onRemove(): void;
};

/**
 * One block of the layout: a handle to drag it, buttons to move it without a pointer, its
 * visibility, and its editor. A locked block (above the person's role) shows none of its content
 * and can only be moved.
 */
export function BlockCard({
  block,
  index,
  total,
  actor,
  roles,
  onChange,
  onMinRole,
  onMove,
  onRemove,
}: BlockCardProps): ReactElement {
  const selectId = useId();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: block.id });
  const ui = blockUi[block.type];
  const label = ui?.label ?? block.type;
  const lockedBlock = isLocked(block);

  return (
    <li
      ref={setNodeRef}
      aria-label={`Bloc ${index + 1} : ${label}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`grid gap-3 rounded-lg border bg-card p-3 ${isDragging ? 'z-10 opacity-80 shadow-lg' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          ref={setActivatorNodeRef}
          aria-label={`Déplacer le bloc ${index + 1}`}
          {...attributes}
          {...listeners}
        >
          <GripVerticalIcon aria-hidden="true" />
        </Button>
        <span className="font-medium">{label}</span>
        {lockedBlock && <Badge variant="secondary">Bloc réservé</Badge>}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={index === 0}
            aria-label={`Monter le bloc ${index + 1}`}
            onClick={() => onMove(index - 1)}
          >
            Monter
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={index === total - 1}
            aria-label={`Descendre le bloc ${index + 1}`}
            onClick={() => onMove(index + 1)}
          >
            Descendre
          </Button>
          {!lockedBlock && (
            <Button type="button" size="xs" variant="outline" onClick={onRemove}>
              Supprimer le bloc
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
          <div className="flex items-center gap-2">
            <Label htmlFor={selectId}>Visible par</Label>
            <NativeSelect
              id={selectId}
              size="sm"
              value={block.minRole}
              onChange={(event) => onMinRole(event.target.value as Role)}
            >
              {roles.map((role) => (
                <option key={role} value={role}>
                  {visibilityLabel(role)}
                </option>
              ))}
            </NativeSelect>
          </div>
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
