// The control that picks the scopes of a content (page, post, play, image): a button that shows
// the chosen names and opens a list of checkboxes. A page also offers « Hériter du parent » as a
// first checkbox, which sets the other ones aside. It sends one hidden `scopeIds` field per chosen
// scope, so a form posts it like a repeated field.
import { cn } from 'cn';
import { ChevronDownIcon } from 'lucide-react';
import { useId } from 'react';

import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';

export type ScopeChoice = {
  id: string;
  label: string;
  /** A scope the content has and the person cannot change: it stays ticked and cannot be toggled. */
  locked?: boolean;
};

type ScopesFieldProps = {
  id?: string;
  /** The field name of the hidden inputs. */
  name?: string;
  /** Every scope shown in the list, in order. */
  options: readonly ScopeChoice[];
  /** The ids that are ticked. */
  value: readonly string[];
  onValueChange: (ids: string[]) => void;
  /** Shown on the button when nothing is ticked. */
  emptyLabel?: string;
  /** The « Hériter du parent » choice of a page: its text and whether it is ticked. */
  inherit?: { label: string; checked: boolean; onCheckedChange: (checked: boolean) => void };
  /** The whole control cannot be changed (a person who cannot change the scopes). */
  disabled?: boolean;
  className?: string;
};

const checkboxClass = 'size-4 shrink-0 accent-[var(--color-brand,currentColor)]';

export function ScopesField({
  id,
  name = 'scopeIds',
  options,
  value,
  onValueChange,
  emptyLabel = 'Aucun périmètre',
  inherit,
  disabled = false,
  className,
}: ScopesFieldProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  const inherited = inherit?.checked === true;
  const labels = new Map(options.map((option) => [option.id, option.label]));
  const chosen = value.map((scopeId) => labels.get(scopeId) ?? 'Périmètre supprimé');
  const summary = inherited ? inherit.label : chosen.length > 0 ? chosen.join(', ') : emptyLabel;

  const toggle = (scopeId: string, checked: boolean) => {
    onValueChange(checked ? [...value, scopeId] : value.filter((item) => item !== scopeId));
  };

  return (
    <div className={cn('w-full', className)} data-slot="scopes-field">
      {!inherited &&
        value.map((scopeId) => <input key={scopeId} type="hidden" name={name} value={scopeId} />)}
      <Popover>
        <PopoverTrigger
          id={fieldId}
          disabled={disabled}
          title={summary}
          className="flex h-8 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-transparent py-1 pr-2.5 pl-2.5 text-left text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
        >
          <span className="truncate">{summary}</span>
          <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-2">
          <div role="group" aria-label="Périmètres" className="grid gap-1">
            {inherit && (
              <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
                <input
                  type="checkbox"
                  className={checkboxClass}
                  checked={inherit.checked}
                  onChange={(event) => inherit.onCheckedChange(event.target.checked)}
                />
                <span>{inherit.label}</span>
              </label>
            )}
            {options.length === 0 && (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">
                Aucun périmètre disponible.
              </p>
            )}
            {options.map((option) => (
              <label
                key={option.id}
                className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted has-[input:disabled]:cursor-not-allowed has-[input:disabled]:opacity-60"
              >
                <input
                  type="checkbox"
                  className={checkboxClass}
                  checked={!inherited && value.includes(option.id)}
                  disabled={inherited || option.locked === true}
                  onChange={(event) => toggle(option.id, event.target.checked)}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
