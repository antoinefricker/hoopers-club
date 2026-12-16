import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Input } from './input';

describe('Input', () => {
  it.each(['date', 'datetime-local', 'time'])('is 180px wide for a %s field', (type) => {
    render(<Input aria-label="Date" type={type} />);

    expect(screen.getByLabelText('Date')).toHaveClass('w-[180px]');
    expect(screen.getByLabelText('Date')).not.toHaveClass('w-full');
  });

  it('fills its column for a text field', () => {
    render(<Input aria-label="Titre" type="text" />);

    expect(screen.getByLabelText('Titre')).toHaveClass('w-full');
  });
});
