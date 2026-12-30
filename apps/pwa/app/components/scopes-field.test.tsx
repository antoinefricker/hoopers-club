import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { ScopesField } from './scopes-field';

const OPTIONS = [
  { id: 'a', label: 'Équipe Jeunes' },
  { id: 'b', label: 'Partenaires' },
  { id: 'c', label: 'Seniors', locked: true },
];

function Harness({
  initial = [],
  withInherit = false,
}: {
  initial?: string[];
  withInherit?: boolean;
}) {
  const [value, setValue] = useState(initial);
  const [inherit, setInherit] = useState(withInherit);
  return (
    <form data-testid="form">
      <ScopesField
        options={OPTIONS}
        value={value}
        onValueChange={setValue}
        inherit={
          withInherit
            ? {
                label: 'Hériter du parent (Seniors)',
                checked: inherit,
                onCheckedChange: setInherit,
              }
            : undefined
        }
      />
    </form>
  );
}

const posted = (form: HTMLElement) =>
  new FormData(form as HTMLFormElement).getAll('scopeIds') as string[];

describe('ScopesField', () => {
  it('shows « Aucun périmètre » when nothing is chosen', () => {
    render(<Harness />);
    expect(screen.getByRole('button', { name: /Aucun périmètre/ })).toBeInTheDocument();
  });

  it('lists the chosen names on the button and posts one field per scope', async () => {
    const user = userEvent.setup();
    render(<Harness initial={['a']} />);
    expect(screen.getByRole('button', { name: /Équipe Jeunes/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button'));
    await user.click(screen.getByRole('checkbox', { name: 'Partenaires' }));

    expect(screen.getByRole('button', { name: /Équipe Jeunes, Partenaires/ })).toBeInTheDocument();
    expect(posted(screen.getByTestId('form'))).toEqual(['a', 'b']);
  });

  it('unticks a scope', async () => {
    const user = userEvent.setup();
    render(<Harness initial={['a', 'b']} />);
    await user.click(screen.getByRole('button'));
    await user.click(screen.getByRole('checkbox', { name: 'Équipe Jeunes' }));
    expect(posted(screen.getByTestId('form'))).toEqual(['b']);
  });

  it('keeps a locked scope ticked and refuses to toggle it', async () => {
    const user = userEvent.setup();
    render(<Harness initial={['c']} />);
    await user.click(screen.getByRole('button'));
    const locked = screen.getByRole('checkbox', { name: 'Seniors' });
    expect(locked).toBeChecked();
    expect(locked).toBeDisabled();
    expect(posted(screen.getByTestId('form'))).toEqual(['c']);
  });

  it('sets the scopes aside when the page inherits, and posts none', async () => {
    const user = userEvent.setup();
    render(<Harness initial={['a']} withInherit />);
    expect(
      screen.getByRole('button', { name: /Hériter du parent \(Seniors\)/ }),
    ).toBeInTheDocument();
    expect(posted(screen.getByTestId('form'))).toEqual([]);

    await user.click(screen.getByRole('button'));
    const group = screen.getByRole('group', { name: 'Périmètres' });
    expect(within(group).getByRole('checkbox', { name: 'Équipe Jeunes' })).toBeDisabled();

    await user.click(within(group).getByRole('checkbox', { name: /Hériter du parent/ }));
    expect(within(group).getByRole('checkbox', { name: 'Équipe Jeunes' })).toBeEnabled();
    expect(posted(screen.getByTestId('form'))).toEqual(['a']);
  });
});
