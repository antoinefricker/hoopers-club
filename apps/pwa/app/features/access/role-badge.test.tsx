import { ROLES } from '@hoopers-club/core/access/types';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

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

  it('is light grey and names the scope when the role is held on a scope', () => {
    const { container } = render(<RoleBadge level="editor" scope="Jeunes" />);
    const badge = container.firstElementChild as HTMLElement;

    expect(screen.getByText('Éditeur · Jeunes')).toBeVisible();
    expect(badge).toHaveAttribute('data-variant', 'secondary');
  });

  it('shows only the icon and the scope when compact, with the role as a tooltip', () => {
    const { container } = render(<RoleBadge level="manager" scope="Jeunes" compact />);
    const badge = container.firstElementChild as HTMLElement;

    expect(badge).toHaveAttribute('title', 'Gestionnaire · Jeunes');
    expect(badge).toHaveTextContent('Gestionnaire · Jeunes');
    expect(screen.getByText('Gestionnaire ·')).toHaveClass('sr-only');
    expect(screen.getByText(/Jeunes/)).toBeVisible();
    expect(badge).not.toHaveClass('size-6');
    expect(badge).toHaveAttribute('data-variant', 'secondary');
  });

  it('stays blue without a scope', () => {
    const { container } = render(<RoleBadge level="manager" scope={null} />);

    expect(container.firstElementChild).toHaveAttribute('data-variant', 'info');
  });

  describe('removable', () => {
    it('has no remove button by default', () => {
      render(<RoleBadge level="editor" scope="Jeunes" />);

      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('ends with a × button that calls onRemove, named after the badge', async () => {
      const onRemove = vi.fn();
      render(<RoleBadge level="editor" scope="Jeunes" onRemove={onRemove} />);

      await userEvent.click(
        screen.getByRole('button', { name: 'Retirer le rôle Éditeur · Jeunes' }),
      );

      expect(onRemove).toHaveBeenCalledTimes(1);
    });

    it('takes the label of the button from removeLabel', () => {
      render(<RoleBadge level="manager" onRemove={() => {}} removeLabel="Enlever Gestionnaire" />);

      expect(screen.getByRole('button', { name: 'Enlever Gestionnaire' })).toBeInTheDocument();
    });

    it('is not a round icon even when compact and global, so the button has room', () => {
      const { container } = render(<RoleBadge level="member" compact onRemove={() => {}} />);

      expect(container.firstElementChild).not.toHaveClass('size-6');
      expect(screen.getByRole('button', { name: 'Retirer le rôle Membre' })).toBeInTheDocument();
    });

    it('does not submit a surrounding form', async () => {
      const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
      render(
        <form onSubmit={onSubmit}>
          <RoleBadge level="member" onRemove={() => {}} />
        </form>,
      );

      await userEvent.click(screen.getByRole('button'));

      expect(onSubmit).not.toHaveBeenCalled();
    });
  });
});
