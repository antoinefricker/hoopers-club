import { roleRank } from '@hoopers-club/core/access/rules';
import type { Role } from '@hoopers-club/core/access/types';
import { useId, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Label } from '~/components/ui/label';
import { NativeSelect, NativeSelectOption } from '~/components/ui/native-select';

import { type AssignmentChoice, GLOBAL_SCOPE } from './assignment-choices';
import { RoleBadge } from './role-badge';
import { ROLE_LABELS } from './roles';

/** One role held on a scope, as a badge: the `role:scope` value, the role and its scope label. */
export type AssignmentItem = {
  value: string;
  role: Role;
  /** The label of the scope, or null when the role is global. */
  scope: string | null;
  /** Whether the badge has a × button. Defaults to true. */
  removable?: boolean;
};

/**
 * Orders assignments like the rest of the product (see « Architecture rules » in CLAUDE.md): the
 * highest role first; at the same role, the global one before the scoped ones, then by scope label.
 */
export function sortAssignmentItems(items: AssignmentItem[]): AssignmentItem[] {
  return [...items].sort(
    (a, b) =>
      roleRank(b.role) - roleRank(a.role) ||
      Number(a.scope !== null) - Number(b.scope !== null) ||
      (a.scope ?? '').localeCompare(b.scope ?? '', 'fr'),
  );
}

type AssignmentsEditorProps = {
  /** What may be added, from the access rules. Without any choice, the add row is not shown. */
  choices: AssignmentChoice[];
  /** The roles held now, shown as removable badges. */
  items: AssignmentItem[];
  /** Called with the `role:scope` value of the pair to add. */
  onAdd: (value: string) => void;
  /** Called with the `role:scope` value of the badge whose × was clicked. */
  onRemove: (value: string) => void;
  /** The most roles, when there is a limit: « Ajouter » is disabled once reached. */
  max?: number;
  /** What to say when `max` is reached. */
  maxMessage?: string;
  /** What to say when there is no role. Nothing is shown by default. */
  emptyMessage?: string;
};

/** The scope to select when the role changes: the current one if the role allows it. */
function scopeFor(choice: AssignmentChoice | undefined, current: string): string {
  if (!choice) return GLOBAL_SCOPE;
  if (choice.scopes.some((scope) => scope.value === current)) return current;
  return choice.scopes[0]?.value ?? GLOBAL_SCOPE;
}

/**
 * The roles of someone or of an invitation: a badge for each role held, with a × button, then one
 * row to add a role: a « Rôle » select of 180px, a « Périmètre » select that fills the rest of the
 * line (220px at least) and « Ajouter », on one line from the `sm` breakpoint. It holds no state
 * about the roles: the screen decides what adding and removing mean (a list to post with a form,
 * or a request sent at once). The selects only offer what `choices` allows, and `admin` is always
 * global, so its scope is fixed.
 */
export function AssignmentsEditor({
  choices,
  items,
  onAdd,
  onRemove,
  max,
  maxMessage,
  emptyMessage,
}: AssignmentsEditorProps) {
  const roleId = useId();
  const scopeId = useId();
  const [role, setRole] = useState('');
  const [scope, setScope] = useState(GLOBAL_SCOPE);

  const choice = choices.find((candidate) => candidate.role === role);
  const value = `${role}:${scope}`;
  const duplicate = role !== '' && items.some((item) => item.value === value);
  const full = max !== undefined && items.length >= max;

  return (
    <div className="grid gap-3">
      {items.length === 0 ? (
        emptyMessage && <p>{emptyMessage}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {items.map((item) => (
            <li key={item.value}>
              <RoleBadge
                level={item.role}
                scope={item.scope}
                removeLabel={`Retirer le rôle ${ROLE_LABELS[item.role]} · ${item.scope ?? 'global'}`}
                onRemove={item.removable === false ? undefined : () => onRemove(item.value)}
              />
            </li>
          ))}
        </ul>
      )}

      {choices.length > 0 && (
        <div className="grid gap-1">
          <div className="flex flex-wrap items-end gap-2 sm:flex-nowrap">
            <div className="grid w-[180px] shrink-0 gap-1.5">
              <Label htmlFor={roleId}>Rôle</Label>
              <NativeSelect
                id={roleId}
                aria-label="Rôle à ajouter"
                className="w-full"
                value={role}
                aria-invalid={duplicate || undefined}
                onChange={(event) => {
                  const next = event.target.value;
                  setRole(next);
                  setScope(
                    scopeFor(
                      choices.find((candidate) => candidate.role === next),
                      scope,
                    ),
                  );
                }}
              >
                <NativeSelectOption value="" disabled>
                  Choisir un rôle…
                </NativeSelectOption>
                {choices.map((candidate) => (
                  <NativeSelectOption key={candidate.role} value={candidate.role}>
                    {candidate.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="grid min-w-[220px] flex-1 gap-1.5">
              <Label htmlFor={scopeId}>Périmètre</Label>
              <NativeSelect
                id={scopeId}
                aria-label="Périmètre du rôle à ajouter"
                className="w-full"
                value={scope}
                disabled={!choice || choice.role === 'admin'}
                aria-invalid={duplicate || undefined}
                onChange={(event) => setScope(event.target.value)}
              >
                {(choice?.scopes ?? [{ value: GLOBAL_SCOPE, label: 'Global' }]).map((option) => (
                  <NativeSelectOption key={option.value} value={option.value}>
                    {option.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <Button
              type="button"
              variant="outline"
              className="shrink-0"
              disabled={role === '' || duplicate || full}
              onClick={() => {
                onAdd(value);
                setRole('');
                setScope(GLOBAL_SCOPE);
              }}
            >
              Ajouter
            </Button>
          </div>
          {duplicate && (
            <p role="alert" className="text-sm text-destructive">
              Ce rôle est déjà donné sur ce périmètre.
            </p>
          )}
          {full && maxMessage && <p className="text-sm text-muted-foreground">{maxMessage}</p>}
        </div>
      )}
    </div>
  );
}
