import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import Home, { meta } from '../../app/routes/_public._index';

function renderHome() {
  const Stub = createRoutesStub([{ path: '/', Component: Home }]);
  return render(<Stub />);
}

describe('home page', () => {
  it('is written in French', () => {
    renderHome();

    expect(screen.getByRole('heading', { name: 'HoopersClub' })).toBeInTheDocument();
    expect(screen.getByText('Le site internet de votre club de basket.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Découvrir' })).toBeInTheDocument();
  });

  it('links to the login page', () => {
    renderHome();

    expect(screen.getByRole('link', { name: 'Se connecter' })).toHaveAttribute(
      'href',
      '/auth/login',
    );
  });

  it('can be reached with the keyboard', async () => {
    const user = userEvent.setup();
    renderHome();

    await user.tab();

    expect(screen.getByRole('button', { name: 'Découvrir' })).toHaveFocus();
  });

  it('sets a title and a description', () => {
    const tags = meta({} as Parameters<typeof meta>[0]);

    expect(tags).toContainEqual({ title: 'HoopersClub' });
    expect(tags).toContainEqual(expect.objectContaining({ name: 'description' }));
  });
});
