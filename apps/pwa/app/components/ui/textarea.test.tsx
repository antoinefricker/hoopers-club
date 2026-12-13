import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Textarea } from './textarea';

describe('Textarea', () => {
  it('shows 3 lines by default', () => {
    render(<Textarea aria-label="Texte" />);

    expect(screen.getByRole('textbox', { name: 'Texte' })).toHaveAttribute('rows', '3');
  });

  it('shows the number of lines it is given', () => {
    render(<Textarea aria-label="Texte" rows={6} />);

    expect(screen.getByRole('textbox', { name: 'Texte' })).toHaveAttribute('rows', '6');
  });
});

describe('Textarea counter', () => {
  it('shows nothing unless it is asked to', () => {
    render(<Textarea aria-label="Texte" defaultValue="abc" />);

    expect(screen.queryByText(/caractères/)).not.toBeInTheDocument();
  });

  it('aligns the counter to the right, with a horizontal padding of 10px, raised by 5px', () => {
    render(<Textarea aria-label="Texte" showCount />);

    expect(screen.getByText('0 caractères')).toHaveClass('px-[10px]', 'text-right', '-mt-[5px]');
  });

  it('counts the characters typed, and starts from the initial value', async () => {
    const person = userEvent.setup();
    render(<Textarea aria-label="Texte" defaultValue="abc" showCount />);

    expect(screen.getByText('3 caractères')).toBeInTheDocument();
    await person.type(screen.getByRole('textbox', { name: 'Texte' }), 'de');
    expect(screen.getByText('5 caractères')).toBeInTheDocument();
  });

  it('shows the recommended length next to the count', async () => {
    const person = userEvent.setup();
    render(<Textarea aria-label="Texte" showCount recommendedLength={160} />);

    expect(screen.getByText('0/160 caractères')).toBeInTheDocument();
    await person.type(screen.getByRole('textbox', { name: 'Texte' }), 'abcd');
    expect(screen.getByText('4/160 caractères')).toBeInTheDocument();
  });

  it('does not show the maximum length of the field, which is a limit and not a recommendation', () => {
    render(<Textarea aria-label="Texte" showCount maxLength={300} />);

    expect(screen.getByText('0 caractères')).toBeInTheDocument();
  });

  it('follows a controlled value, and formats big numbers in French', () => {
    render(<Textarea aria-label="Texte" showCount value={'a'.repeat(1200)} readOnly />);

    expect(screen.getByText(/^1\s200 caractères$/)).toBeInTheDocument();
  });

  it('describes the field with the counter, and keeps the description it was given', () => {
    render(
      <>
        <p id="aide">Aide</p>
        <Textarea aria-label="Texte" showCount aria-describedby="aide" id="champ" />
      </>,
    );

    expect(screen.getByRole('textbox', { name: 'Texte' })).toHaveAttribute(
      'aria-describedby',
      'aide champ-count',
    );
  });

  it('calls the onChange it is given', async () => {
    const person = userEvent.setup();
    const onChange = vi.fn();
    render(<Textarea aria-label="Texte" showCount onChange={onChange} />);

    await person.type(screen.getByRole('textbox', { name: 'Texte' }), 'a');

    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
