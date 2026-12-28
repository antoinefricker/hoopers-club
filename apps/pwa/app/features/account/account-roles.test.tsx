import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AccountRoles } from './account-roles';

describe('AccountRoles', () => {
  it('shows a global role in light blue and a scoped role in light grey with its scope', () => {
    render(
      <AccountRoles
        roles={[
          { role: 'manager', scope: null },
          { role: 'editor', scope: 'Partenaires' },
        ]}
      />,
    );

    expect(screen.getByText('Gestionnaire').closest('[data-role]')).toHaveAttribute(
      'data-variant',
      'info',
    );
    expect(screen.getByText('Éditeur · Partenaires').closest('[data-role]')).toHaveAttribute(
      'data-variant',
      'secondary',
    );
  });
});
