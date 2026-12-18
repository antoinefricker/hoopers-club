import { MAX_INVITATION_ASSIGNMENTS } from '@hoopers-club/core/access/schemas';
import { useState } from 'react';

import type { AssignmentChoice } from './assignment-choices';
import { type AssignmentItem, AssignmentsEditor, sortAssignmentItems } from './assignments-editor';
import { parseAssignmentValue } from './roles';

type AssignmentsFieldProps = {
  /** What may be chosen, from the access rules. */
  choices: AssignmentChoice[];
  /** The roles to start from, as the badges show them. */
  defaultItems?: AssignmentItem[];
  /** The most roles. */
  max?: number;
  /** What to say while there is no role. */
  emptyMessage?: string;
};

/**
 * The roles of a form, chosen with `AssignmentsEditor`: the list lives in the field, and every
 * role is posted as one `assignment` field (`role:scope`, see `assignmentValue`). Used where the
 * roles are saved with the form, such as an invitation.
 */
export function AssignmentsField({
  choices,
  defaultItems = [],
  max = MAX_INVITATION_ASSIGNMENTS,
  emptyMessage,
}: AssignmentsFieldProps) {
  const [items, setItems] = useState(() => sortAssignmentItems(defaultItems));

  const add = (value: string) => {
    const pair = parseAssignmentValue(value);
    const role = choices.find((choice) => choice.role === pair?.role);
    if (!pair || !role) return;
    const scope =
      pair.scopeId === null
        ? null
        : (role.scopes.find((candidate) => candidate.value === pair.scopeId)?.label ??
          'Périmètre supprimé');
    setItems((current) => sortAssignmentItems([...current, { value, role: role.role, scope }]));
  };

  return (
    <>
      {items.map((item) => (
        <input key={item.value} type="hidden" name="assignment" value={item.value} />
      ))}
      <AssignmentsEditor
        choices={choices}
        items={items}
        onAdd={add}
        onRemove={(value) => setItems((current) => current.filter((item) => item.value !== value))}
        max={max}
        emptyMessage={emptyMessage}
        maxMessage={`Une invitation ne peut pas donner plus de ${max} rôles.`}
      />
    </>
  );
}
