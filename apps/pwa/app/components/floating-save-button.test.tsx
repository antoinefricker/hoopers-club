import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FloatingSaveButton } from './floating-save-button';

describe('FloatingSaveButton', () => {
  it('is a submit button named « Enregistrer », in a sticky wrapper at the right', () => {
    const { container } = render(<FloatingSaveButton saving={false} />);

    const button = screen.getByRole('button', { name: 'Enregistrer' });
    expect(button).toHaveAttribute('type', 'submit');
    expect(button).toBeEnabled();
    const wrapper = container.firstElementChild!;
    expect(wrapper).toHaveClass('sticky', 'bottom-4', 'justify-end');
  });

  it('is disabled and says « Enregistrement… » while saving', () => {
    render(<FloatingSaveButton saving />);

    expect(screen.getByRole('button', { name: 'Enregistrement…' })).toBeDisabled();
  });
});
