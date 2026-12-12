import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Callout } from './callout';

describe('Callout', () => {
  it('renders its content in a plain box when there is no title', () => {
    render(<Callout variant="info">Contenu</Callout>);
    expect(screen.getByText('Contenu')).toBeInTheDocument();
    expect(document.querySelector('details')).toBeNull();
  });

  it('is not announced as an alert', () => {
    render(<Callout variant="error">Contenu</Callout>);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('exposes its variant', () => {
    render(<Callout variant="success">Contenu</Callout>);
    expect(screen.getByText('Contenu').closest('[data-slot="callout"]')).toHaveAttribute(
      'data-variant',
      'success',
    );
  });

  it('defaults to the default variant', () => {
    render(<Callout>Contenu</Callout>);
    expect(screen.getByText('Contenu').closest('[data-slot="callout"]')).toHaveAttribute(
      'data-variant',
      'default',
    );
  });

  it('becomes collapsible and open by default when it has a title', () => {
    render(<Callout title="Règles du club">Contenu</Callout>);
    const details = document.querySelector('details');
    expect(details).not.toBeNull();
    expect(details).toHaveProperty('open', true);
    expect(screen.getByText('Règles du club')).toBeInTheDocument();
  });

  it('starts closed with defaultOpen={false} and opens on click', () => {
    render(
      <Callout title="Règles du club" defaultOpen={false}>
        Contenu
      </Callout>,
    );
    const details = document.querySelector('details') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    fireEvent.click(screen.getByText('Règles du club'));
    expect(details.open).toBe(true);
  });

  it('shows an optional icon next to the title', () => {
    render(
      <Callout title="Info" icon={<svg data-testid="icon" />}>
        Contenu
      </Callout>,
    );
    expect(screen.getByTestId('icon')).toBeInTheDocument();
  });
});
