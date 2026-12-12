import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PUBLICATION_STATE_LABELS, type PublicationState } from './publication';
import { PublicationBadge } from './publication-badge';

const STATES = Object.keys(PUBLICATION_STATE_LABELS) as PublicationState[];

describe('PublicationBadge', () => {
  it.each(STATES)('shows the label and an icon for the state %s', (state) => {
    const { container } = render(<PublicationBadge state={state} />);

    expect(screen.getByText(PUBLICATION_STATE_LABELS[state])).toBeVisible();
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(container.firstElementChild).not.toHaveAttribute('data-compact');
  });

  it.each(STATES)('keeps the label for screen readers when %s is compact', (state) => {
    const { container } = render(<PublicationBadge state={state} compact />);
    const badge = container.firstElementChild as HTMLElement;

    expect(badge).toHaveAttribute('data-compact', 'true');
    expect(badge).toHaveAttribute('title', PUBLICATION_STATE_LABELS[state]);
    expect(screen.getByText(PUBLICATION_STATE_LABELS[state])).toHaveClass('sr-only');
    expect(badge.querySelector('svg')).toBeInTheDocument();
  });

  it('uses the same color as the full badge when compact', () => {
    const full = render(<PublicationBadge state="expired" />).container.firstElementChild;
    const compact = render(<PublicationBadge state="expired" compact />).container
      .firstElementChild;

    expect(compact?.getAttribute('data-variant')).toBe(full?.getAttribute('data-variant'));
  });
});
