import { hornsPlay } from '@hoopers-club/core/plays/samples/horns';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlayView } from './play-view';

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => vi.unstubAllGlobals());

describe('PlayView', () => {
  it('draws the court under the name of the play', () => {
    render(<PlayView play={hornsPlay} />);

    expect(
      screen.getByRole('img', { name: `Schéma du système : ${hornsPlay.name}` }),
    ).toBeVisible();
    expect(screen.getAllByTestId('token')).toHaveLength(hornsPlay.players.length);
  });

  it('turns a half court a quarter so the basket is up', () => {
    render(<PlayView play={{ ...hornsPlay, extent: 'half' }} />);

    expect(screen.getByTestId('court-turn')).toHaveAttribute('transform', 'rotate(-90)');
  });

  it('leaves a full court as it is', () => {
    render(<PlayView play={hornsPlay} />);

    expect(screen.getByTestId('court-turn')).not.toHaveAttribute('transform');
  });

  it('lists the variants and switches to the one picked', async () => {
    render(<PlayView play={hornsPlay} />);
    const tree = screen.getByRole('navigation', { name: 'Variantes du système' });
    const [root, variant] = Array.from(tree.querySelectorAll('button'));

    expect(root).toHaveAttribute('aria-current', 'true');
    await userEvent.click(variant!);

    expect(variant).toHaveAttribute('aria-current', 'true');
    expect(root).not.toHaveAttribute('aria-current');
  });

  it('puts the playhead at the step a variant forks from when it is picked', async () => {
    render(<PlayView play={hornsPlay} />);
    const tree = screen.getByRole('navigation', { name: 'Variantes du système' });
    const [root, variant] = Array.from(tree.querySelectorAll('button'));

    await userEvent.click(variant!);
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '4');

    await userEvent.click(root!);
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '0');
  });

  it('shows no list of variants for a play with a single branch', () => {
    const [root] = hornsPlay.branches;
    render(<PlayView play={{ ...hornsPlay, branches: [root!] }} />);

    expect(screen.queryByRole('navigation', { name: 'Variantes du système' })).toBeNull();
  });

  it('plays and pauses from the button', async () => {
    render(<PlayView play={hornsPlay} />);

    await userEvent.click(screen.getByRole('button', { name: 'Lecture' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Lecture' })).toBeVisible();
  });

  it('jumps to the next step and names it over the court', async () => {
    render(<PlayView play={hornsPlay} />);
    const caption = screen.getByTestId('step-caption');
    expect(caption).toHaveTextContent('');

    await userEvent.click(screen.getByRole('button', { name: 'Étape suivante' }));

    expect(caption).toHaveTextContent('Double high screen');
    // The caption starts with the `hidden` class: it only shows if an inline display overrides it.
    expect(caption.style.display).toBe('block');
    expect(screen.getByText('2,0 s')).toBeVisible();
  });

  it('marks each step on the scrubber', () => {
    render(<PlayView play={hornsPlay} />);

    expect(screen.getAllByTestId('step-mark').length).toBeGreaterThan(0);
  });

  it('draws the marks in a box exactly as tall as the slider, so they sit on its track', () => {
    // The scrubber is also framed in a column that centres it, where a box that grows would
    // stand the slider at its top and the marks, at half of the box's height, far below it.
    render(<PlayView play={hornsPlay} />);

    const mark = screen.getAllByTestId('step-mark')[0]!;
    const box = mark.parentElement!.parentElement!;
    const slider = screen
      .getByRole('slider', { name: 'Position de lecture' })
      .closest('[data-slot="slider"]');

    expect(slider?.parentElement).toBe(box);
    expect(box.className).not.toMatch(/flex-1/);
  });

  it('tells elapsed time (blue), available time and empty time apart on the scrubber', () => {
    // Watching, the content ends where the scrubber does, so every tone but the elapsed one is
    // the available grey.
    render(<PlayView play={hornsPlay} />);

    const slider = screen
      .getByRole('slider', { name: 'Position de lecture' })
      .closest<HTMLElement>('[data-slot="slider"]')!;

    expect(slider.querySelector('[data-slot="slider-range"]')?.className).toMatch(/bg-\[#228be6\]/);
    expect(slider.style.getPropertyValue('--available')).toBe('100%');
    expect(slider.querySelector('[data-slot="slider-track"]')?.className).toMatch(
      /var\(--available\)/,
    );
  });

  it('names the scrubber for assistive technology', () => {
    render(<PlayView play={hornsPlay} />);

    expect(screen.getByRole('slider', { name: 'Position de lecture' })).toBeVisible();
  });

  it('offers the path display, opens on the current step, and has no handles button', async () => {
    render(<PlayView play={hornsPlay} />);

    expect(
      screen.getByRole('button', { name: 'Affichage des tracés : tracés en cours' }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: /poignées/ })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: /Affichage des tracés/ }));
    await userEvent.click(screen.getByRole('radio', { name: 'Aucun tracé' }));

    expect(screen.queryByTestId('player-path')).toBeNull();
  });
});
