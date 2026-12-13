import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ScopeBadge } from './scope-badge';

/** The class names lucide gives its icons: `lucide-bookmark`, `lucide-bookmark-off`. */
const iconOf = (container: HTMLElement) => container.querySelector('svg');

describe('ScopeBadge', () => {
  it('shows the label and a bookmark, in grey', () => {
    const { container } = render(<ScopeBadge label="Partenaires" />);
    const badge = container.firstElementChild as HTMLElement;

    expect(screen.getByText('Partenaires')).toBeVisible();
    expect(iconOf(container)).toHaveClass('lucide-bookmark');
    expect(iconOf(container)).toHaveAttribute('aria-hidden', 'true');
    expect(badge).toHaveAttribute('data-variant', 'secondary');
    expect(badge).not.toHaveAttribute('data-compact');
  });

  it('shows a crossed bookmark and says so when there is no scope', () => {
    const { container } = render(<ScopeBadge label={null} />);

    expect(screen.getByText('Aucun périmètre')).toBeVisible();
    expect(iconOf(container)).toHaveClass('lucide-bookmark-off');
    expect(container.firstElementChild).toHaveAttribute('data-variant', 'secondary');
  });

  it('keeps the label for screen readers and as a tooltip when compact', () => {
    const { container } = render(<ScopeBadge label="Partenaires" compact />);
    const badge = container.firstElementChild as HTMLElement;

    expect(badge).toHaveAttribute('data-compact', 'true');
    expect(badge).toHaveAttribute('title', 'Partenaires');
    expect(screen.getByText('Partenaires')).toHaveClass('sr-only');
    expect(iconOf(container)).toBeInTheDocument();
  });

  it('keeps the crossed bookmark and its label when compact without a scope', () => {
    const { container } = render(<ScopeBadge label={null} compact />);

    expect(iconOf(container)).toHaveClass('lucide-bookmark-off');
    expect(screen.getByText('Aucun périmètre')).toHaveClass('sr-only');
    expect(container.firstElementChild).toHaveAttribute('title', 'Aucun périmètre');
  });
});
