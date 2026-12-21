import { hornsPlay } from '@hoopers-club/core/plays/samples/horns';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PlayView } from './play-view';

describe('PlayView', () => {
  it('shows the play with its player and its title', () => {
    render(<PlayView data={{ play: { id: hornsPlay.id, title: 'Horns', document: hornsPlay } }} />);

    expect(screen.getByRole('img', { name: /Schéma du système/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lecture' })).toBeInTheDocument();
    expect(screen.getByText('Horns')).toBeInTheDocument();
  });

  it('shows the variants of a play that has some', () => {
    render(<PlayView data={{ play: { id: hornsPlay.id, title: 'Horns', document: hornsPlay } }} />);

    expect(screen.getByRole('heading', { name: 'Variantes' })).toBeInTheDocument();
  });

  it.each([
    ['no play', { play: null }],
    ['no data', null],
    ['unexpected data', { images: [] }],
  ])('renders nothing for %s', (_name, data) => {
    const { container } = render(<PlayView data={data} />);

    expect(container).toBeEmptyDOMElement();
  });
});
