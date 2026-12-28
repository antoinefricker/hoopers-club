import { blockRegistry } from '@hoopers-club/core/layouts/registry';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { blockUi } from './block-ui';
import { LayoutView } from './layout-view';

describe('LayoutView', () => {
  it('renders the blocks in the order given', () => {
    render(
      <LayoutView
        blocks={[
          { id: '1', type: 'markdown', data: { markdown: 'Premier' } },
          { id: '2', type: 'separator', data: {} },
          { id: '3', type: 'markdown', data: { markdown: 'Second' } },
        ]}
      />,
    );

    const first = screen.getByText('Premier');
    const second = screen.getByText('Second');
    expect(screen.getByRole('separator')).toBeInTheDocument();
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('leaves out a block whose type has no view', () => {
    const { container } = render(
      <LayoutView blocks={[{ id: '1', type: 'carousel', data: { anything: true } }]} />,
    );

    expect(container.textContent).toBe('');
  });

  it('renders nothing for a gallery without images', () => {
    render(
      <LayoutView
        blocks={[
          { id: '1', type: 'markdown', data: { markdown: 'Texte' } },
          { id: '2', type: 'gallery', data: { images: [] } },
        ]}
      />,
    );

    expect(screen.queryAllByRole('img')).toHaveLength(0);
    expect(screen.getByText('Texte')).toBeInTheDocument();
  });
});

describe('blockUi', () => {
  it('lists the same types as the registry of core, so a new block type cannot be forgotten', () => {
    expect(Object.keys(blockUi).sort()).toEqual(blockRegistry.types().sort());
  });

  it('gives each type the same label as the registry', () => {
    for (const type of blockRegistry.types()) {
      expect(blockUi[type]?.label).toBe(blockRegistry.get(type)?.label);
    }
  });

  it('gives each type an icon', () => {
    for (const type of blockRegistry.types()) {
      expect(blockUi[type]?.icon).toBeTruthy();
    }
  });

  it('starts a new block with the same data as the registry of core', () => {
    for (const type of blockRegistry.types()) {
      expect(blockUi[type]?.initialData()).toEqual(blockRegistry.get(type)?.initialData());
    }
  });
});
