import { ROLES } from '@hoopers-club/core/access/types';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { RoleBadge } from './role-badge';
import { ROLE_LABELS } from './roles';

describe('RoleBadge', () => {
  it.each(ROLES)('shows the name of the role %s and an icon, in blue', (role) => {
    const { container } = render(<RoleBadge level={role} />);
    const badge = container.firstElementChild as HTMLElement;

    expect(screen.getByText(ROLE_LABELS[role])).toBeVisible();
    expect(badge.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(badge).toHaveAttribute('data-variant', 'info');
    expect(badge).toHaveAttribute('data-role', role);
    expect(badge).not.toHaveAttribute('data-compact');
  });

  it('gives each role its own icon', () => {
    const icons = ROLES.map((role) => {
      const { container, unmount } = render(<RoleBadge level={role} />);
      const html = container.querySelector('svg')?.getAttribute('class');
      unmount();
      return html;
    });

    expect(new Set(icons).size).toBe(ROLES.length);
  });

  it('says another label when it is given one, and keeps the icon of the role', () => {
    const { container } = render(<RoleBadge level="viewer" label="Compte connecté" />);

    expect(screen.getByText('Compte connecté')).toBeVisible();
    expect(screen.queryByText('Lecteur')).not.toBeInTheDocument();
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('keeps the label for screen readers and as a tooltip when compact', () => {
    const { container } = render(<RoleBadge level="editor" compact />);
    const badge = container.firstElementChild as HTMLElement;

    expect(badge).toHaveAttribute('data-compact', 'true');
    expect(badge).toHaveAttribute('title', 'Éditeur');
    expect(screen.getByText('Éditeur')).toHaveClass('sr-only');
  });
});
