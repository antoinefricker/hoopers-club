import { MAX_INVITATION_ASSIGNMENTS } from '@hoopers-club/core/access/schemas';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';

import { Button } from '~/components/ui/button';
import { NativeSelect, NativeSelectOption } from '~/components/ui/native-select';

import { type AssignmentChoice, GLOBAL_SCOPE } from './assignment-choices';
import { parseAssignmentValue } from './roles';

type Row = { key: number; role: string; scope: string };

type AssignmentsFieldProps = {
  /** What may be chosen, from the access rules. */
  choices: AssignmentChoice[];
  /** The pairs to start from, as `role:scope` values. */
  defaultValues?: string[];
  /**
   * One pair only, with no « Ajouter » and no « Retirer » button: the form of a user page. The row
   * starts empty, and the role is required.
   */
  single?: boolean;
  /** The most rows, when there are several. */
  max?: number;
};

/** The scope to select when the role changes: the current one if the role allows it. */
function scopeFor(choice: AssignmentChoice | undefined, current: string): string {
  if (!choice) return GLOBAL_SCOPE;
  if (choice.scopes.some((scope) => scope.value === current)) return current;
  return choice.scopes[0]?.value ?? GLOBAL_SCOPE;
}

/**
 * Chooses role and scope pairs: a « Rôle » select and a « Périmètre » select on each row. Every
 * chosen row is posted as one `assignment` field (`role:scope`, see `assignmentValue`). The selects
 * only offer what `choices` allows, and `admin` is always global, so its scope is fixed.
 */
export function AssignmentsField({
  choices,
  defaultValues = [],
  single = false,
  max = MAX_INVITATION_ASSIGNMENTS,
}: AssignmentsFieldProps) {
  const [rows, setRows] = useState<Row[]>(() => {
    const parsed = defaultValues.flatMap((value) => {
      const pair = parseAssignmentValue(value);
      return pair ? [{ role: pair.role, scope: pair.scopeId ?? GLOBAL_SCOPE }] : [];
    });
    const start = single && parsed.length === 0 ? [{ role: '', scope: GLOBAL_SCOPE }] : parsed;
    return start.map((row, key) => ({ key, ...row }));
  });
  const [nextKey, setNextKey] = useState(rows.length);

  const update = (key: number, change: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));

  const seen = new Set<string>();
  const duplicates = new Set<number>();
  for (const row of rows) {
    const value = `${row.role}:${row.scope}`;
    if (row.role && seen.has(value)) duplicates.add(row.key);
    seen.add(value);
  }

  return (
    <div className="grid gap-3">
      {rows.map((row, index) => {
        const choice = choices.find((candidate) => candidate.role === row.role);
        const position = single ? '' : ` ${index + 1}`;
        const duplicate = duplicates.has(row.key);
        return (
          <div key={row.key} className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <NativeSelect
                aria-label={`Rôle${position}`}
                value={row.role}
                required
                aria-invalid={duplicate || undefined}
                onChange={(event) => {
                  const role = event.target.value;
                  update(row.key, {
                    role,
                    scope: scopeFor(
                      choices.find((candidate) => candidate.role === role),
                      row.scope,
                    ),
                  });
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
              <NativeSelect
                aria-label={`Périmètre${position}`}
                value={row.scope}
                disabled={!choice || choice.role === 'admin'}
                aria-invalid={duplicate || undefined}
                onChange={(event) => update(row.key, { scope: event.target.value })}
              >
                {(choice?.scopes ?? [{ value: GLOBAL_SCOPE, label: 'Global' }]).map((scope) => (
                  <NativeSelectOption key={scope.value} value={scope.value}>
                    {scope.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {row.role && (
                <input type="hidden" name="assignment" value={`${row.role}:${row.scope}`} />
              )}
              {!single && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={`Retirer le rôle ${index + 1}`}
                  onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}
                >
                  <X aria-hidden="true" />
                </Button>
              )}
            </div>
            {duplicate && (
              <p role="alert" className="text-sm text-destructive">
                Ce rôle est déjà donné sur ce périmètre.
              </p>
            )}
          </div>
        );
      })}
      {!single && (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={rows.length >= max}
            onClick={() => {
              setRows((current) => [...current, { key: nextKey, role: '', scope: GLOBAL_SCOPE }]);
              setNextKey(nextKey + 1);
            }}
          >
            <Plus aria-hidden="true" />
            Ajouter un rôle
          </Button>
          {rows.length >= max && (
            <p className="mt-1 text-sm text-muted-foreground">
              Une invitation ne peut pas donner plus de {max} rôles.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
