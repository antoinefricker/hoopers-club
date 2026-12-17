import { render, screen } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { BackButton } from './back-button';

describe('BackButton', () => {
  it('is a link back to the list, named for screen readers', () => {
    const Stub = createRoutesStub([
      { path: '/', Component: () => <BackButton to="/admin/pages" /> },
    ]);
    render(<Stub />);

    const link = screen.getByRole('link', { name: 'Retour à la liste' });
    expect(link).toHaveAttribute('href', '/admin/pages');
    expect(link).toHaveAttribute('title', 'Retour à la liste');
  });
});
