import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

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
