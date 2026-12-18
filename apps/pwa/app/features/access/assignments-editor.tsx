import { roleRank } from '@hoopers-club/core/access/rules';
import type { Role } from '@hoopers-club/core/access/types';
import { useId, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Callout } from '~/components/ui/callout';
import { Label } from '~/components/ui/label';
import { NativeSelect, NativeSelectOption } from '~/components/ui/native-select';

import { type AssignmentChoice, GLOBAL_SCOPE } from './assignment-choices';
import { findOverlaps, type Overlap } from './assignment-coverage';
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
  /**
   * Called when a person keeps the new role over the roles that overlap it: the value to add and
   * the values to remove. Without it, the roles are removed one by one, then the new one is added.
   * Give it when removing and adding must be one step (a request sent at once).
   */
  onReplace?: (value: string, removed: string[]) => void;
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

/** « Éditeur · Jeunes », « Gestionnaire · global »: a role and its scope as a person reads them. */
function describeItem(item: AssignmentItem | undefined): string {
  return item ? `${ROLE_LABELS[item.role]} · ${item.scope ?? 'global'}` : '';
}

/** The same for a `role:scope` value, with the scope label taken from what may be chosen. */
function describe(choices: AssignmentChoice[], value: string): string {
  const [role, scopeValue] = value.split(':');
  const choice = choices.find((candidate) => candidate.role === role);
  if (!choice) return value;
  const scope =
    scopeValue === GLOBAL_SCOPE
      ? 'global'
      : choice.scopes.find((s) => s.value === scopeValue)?.label;
  return `${choice.label} · ${scope ?? 'périmètre supprimé'}`;
}

/** « A », « A et B », « A, B et C ». */
function list(labels: string[]): string {
  const quoted = labels.map((label) => `« ${label} »`);
  if (quoted.length <= 1) return quoted.join('');
  return `${quoted.slice(0, -1).join(', ')} et ${quoted.at(-1)}`;
}

type OverlapNoticeProps = {
  newLabel: string;
  overlaps: (Overlap & { label: string; removable: boolean })[];
  onKeepOld: () => void;
  onKeepNew: () => void;
};

/**
 * Tells that the new role overlaps roles already held, and lets a person keep the old role or the
 * new one. The new role can only replace roles that the person may remove.
 */
function OverlapNotice({ newLabel, overlaps, onKeepOld, onKeepNew }: OverlapNoticeProps) {
  const covering = overlaps.filter((overlap) => overlap.relation === 'covers-new');
  const covered = overlaps.filter((overlap) => overlap.relation === 'covered-by-new');
  const many = overlaps.length > 1;
  const canReplace = overlaps.every((overlap) => overlap.removable);

  return (
    <Callout variant="warning" role="alert" className="mt-1 grid gap-2">
      {covering.length > 0 && (
        <p>
          « {newLabel} » est déjà couvert par {list(covering.map((overlap) => overlap.label))}.
        </p>
      )}
      {covered.length > 0 && (
        <p>
          « {newLabel} » couvre {list(covered.map((overlap) => overlap.label))}, déjà{' '}
          {covered.length > 1 ? 'donnés' : 'donné'}.
        </p>
      )}
      {!canReplace && <p>Vous ne pouvez pas retirer {many ? 'ces rôles' : 'ce rôle'}.</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onKeepOld}>
          {many ? 'Garder les anciens' : 'Garder l’ancien'}
        </Button>
        {canReplace && (
          <Button type="button" variant="outline" size="sm" onClick={onKeepNew}>
            Garder le nouveau
          </Button>
        )}
      </div>
    </Callout>
  );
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
  onReplace,
  max,
  maxMessage,
  emptyMessage,
}: AssignmentsEditorProps) {
  const roleId = useId();
  const scopeId = useId();
  const [role, setRole] = useState('');
  const [scope, setScope] = useState(GLOBAL_SCOPE);
  // The new role waits for a choice when it covers a role held, or is covered by one.
  const [pending, setPending] = useState<{ value: string; overlaps: Overlap[] } | null>(null);

  const choice = choices.find((candidate) => candidate.role === role);
  const value = `${role}:${scope}`;
  const duplicate = role !== '' && items.some((item) => item.value === value);
  const full = max !== undefined && items.length >= max;

  const reset = () => {
    setRole('');
    setScope(GLOBAL_SCOPE);
    setPending(null);
  };

  const keepNew = () => {
    if (!pending) return;
    const removed = pending.overlaps.map((overlap) => overlap.value);
    if (onReplace) {
      onReplace(pending.value, removed);
    } else {
      removed.forEach(onRemove);
      onAdd(pending.value);
    }
    reset();
  };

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
                  setPending(null);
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
                onChange={(event) => {
                  setPending(null);
                  setScope(event.target.value);
                }}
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
              disabled={role === '' || duplicate || full || pending !== null}
              onClick={() => {
                const overlaps = findOverlaps(
                  items.map((item) => item.value),
                  value,
                );
                if (overlaps.length > 0) {
                  setPending({ value, overlaps });
                  return;
                }
                onAdd(value);
                reset();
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
          {pending && (
            <OverlapNotice
              newLabel={describe(choices, pending.value)}
              overlaps={pending.overlaps.map((overlap) => ({
                ...overlap,
                label: describeItem(items.find((item) => item.value === overlap.value)),
                removable: items.find((item) => item.value === overlap.value)?.removable !== false,
              }))}
              onKeepOld={reset}
              onKeepNew={keepNew}
            />
          )}
        </div>
      )}
    </div>
  );
}
