import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BlockTypeLabel } from './block-type-label';

describe('BlockTypeLabel', () => {
  it('shows the label of a known type with a decorative icon', () => {
    const { container } = render(<BlockTypeLabel type="gallery" />);
    expect(screen.getByText("Galerie d'images")).toBeInTheDocument();
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('falls back to the given label, then to the type, for an unknown type', () => {
    const { rerender } = render(<BlockTypeLabel type="old_block" label="Ancien bloc" />);
    expect(screen.getByText('Ancien bloc')).toBeInTheDocument();
    rerender(<BlockTypeLabel type="old_block" />);
    expect(screen.getByText('old_block')).toBeInTheDocument();
  });
});
