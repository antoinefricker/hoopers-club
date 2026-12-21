import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { RadioGroup, RadioGroupItem } from './radio-group';
import { ScrollArea } from './scroll-area';
import { Slider } from './slider';

describe('DropdownMenu', () => {
  it('opens on its trigger and runs the chosen item', async () => {
    const onSelect = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={onSelect}>Dupliquer</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive">Supprimer</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    expect(screen.queryByRole('menuitem', { name: 'Dupliquer' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Actions' }));
    expect(screen.getByRole('menuitem', { name: 'Supprimer' })).toHaveAttribute(
      'data-variant',
      'destructive',
    );

    await userEvent.click(screen.getByRole('menuitem', { name: 'Dupliquer' }));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('Popover', () => {
  it('shows its content when the trigger is pressed and closes on Escape', async () => {
    render(
      <Popover>
        <PopoverTrigger>Réglages</PopoverTrigger>
        <PopoverContent>Contenu du panneau</PopoverContent>
      </Popover>,
    );

    expect(screen.queryByText('Contenu du panneau')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Réglages' }));
    expect(screen.getByText('Contenu du panneau')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByText('Contenu du panneau')).not.toBeInTheDocument();
  });
});

describe('Slider', () => {
  it('names its thumb and moves with the keyboard', async () => {
    const onValueChange = vi.fn();
    render(
      <Slider
        defaultValue={[10]}
        min={0}
        max={20}
        step={1}
        thumbLabels={['Zoom']}
        onValueChange={onValueChange}
      />,
    );

    const thumb = screen.getByRole('slider', { name: 'Zoom' });
    expect(thumb).toHaveAttribute('aria-valuenow', '10');
    thumb.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onValueChange).toHaveBeenLastCalledWith([11]);
  });
});

describe('RadioGroup', () => {
  it('selects one item at a time', async () => {
    const onValueChange = vi.fn();
    render(
      <RadioGroup defaultValue="fiba" onValueChange={onValueChange} aria-label="Terrain">
        <RadioGroupItem value="fiba" aria-label="FIBA" />
        <RadioGroupItem value="nba" aria-label="NBA" />
      </RadioGroup>,
    );

    expect(screen.getByRole('radio', { name: 'FIBA' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'NBA' }));
    expect(onValueChange).toHaveBeenCalledWith('nba');
    expect(screen.getByRole('radio', { name: 'FIBA' })).not.toBeChecked();
  });
});

describe('ScrollArea', () => {
  it('renders its content', () => {
    render(
      <ScrollArea className="h-10">
        <p>Dans la zone</p>
      </ScrollArea>,
    );
    expect(screen.getByText('Dans la zone')).toBeInTheDocument();
  });
});
