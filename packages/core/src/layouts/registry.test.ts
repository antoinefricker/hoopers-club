import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { type BlockDefinition, blockRegistry, createBlockRegistry } from './registry';

const quote: BlockDefinition<{ text: string }> = {
  type: 'quote',
  label: 'Citation',
  dataSchema: z.strictObject({ text: z.string() }),
  initialData: () => ({ text: '' }),
  imageIds: () => [],
};

describe('the block registry', () => {
  it('holds the four built-in blocks, in display order', () => {
    expect(blockRegistry.types()).toEqual(['markdown', 'separator', 'gallery', 'play']);
    expect(blockRegistry.get('markdown')?.label).toBe('Texte');
    expect(blockRegistry.get('separator')?.label).toBe('Séparateur');
    expect(blockRegistry.get('gallery')?.label).toBe("Galerie d'images");
    expect(blockRegistry.get('play')?.label).toBe('Système de jeu');
  });

  it('gives nothing for a type that is not registered', () => {
    expect(blockRegistry.get('quote')).toBeUndefined();
    expect(blockRegistry.get('')).toBeUndefined();
  });

  it('accepts a new type from another module', () => {
    const registry = createBlockRegistry([]);

    registry.register(quote);

    expect(registry.types()).toEqual(['quote']);
    expect(registry.get('quote')).toBe(quote);
  });

  it('refuses a type that is already registered', () => {
    const registry = createBlockRegistry([quote]);

    expect(() => registry.register(quote)).toThrow(/quote/);
    expect(registry.types()).toEqual(['quote']);
  });

  it('refuses a duplicate in the definitions it is created with', () => {
    expect(() => createBlockRegistry([quote, quote])).toThrow(/quote/);
  });

  it('does not share its types between registries', () => {
    const registry = createBlockRegistry([quote]);

    expect(blockRegistry.get('quote')).toBeUndefined();
    expect(createBlockRegistry([]).types()).toEqual([]);
    expect(registry.types()).toEqual(['quote']);
  });

  it('does not let the caller change the list it returns', () => {
    const registry = createBlockRegistry([quote]);

    registry.types().push('other');

    expect(registry.types()).toEqual(['quote']);
  });
});
