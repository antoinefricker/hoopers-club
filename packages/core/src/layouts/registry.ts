// The block types the server knows. A module adds a block type by registering a definition; the
// web app registers the matching views and editors in its own registry, and a test checks that
// both list the same types.
import type { z } from 'zod';

import { galleryBlock } from './blocks/gallery';
import { markdownBlock } from './blocks/markdown';
import { separatorBlock } from './blocks/separator';
import type { ResolveContext } from './types';

/** What the server needs to store, validate and read one block type. */
export interface BlockDefinition<T = unknown> {
  /** The stable name stored with every block of this type. */
  type: string;
  /** The French name shown to editors. */
  label: string;
  dataSchema: z.ZodType<T>;
  /** The data of a new block. Returns a new object each time. */
  initialData(): T;
  /** The images this data uses, in order. They are tracked so an image in use stays. */
  imageIds(data: T): string[];
  /** Turns the stored data into what a viewer receives, when that needs more than the data. */
  resolve?(data: T, context: ResolveContext): Promise<unknown>;
}

export interface BlockRegistry {
  get(type: string): BlockDefinition | undefined;
  /** The registered types, in registration order. */
  types(): string[];
  /** Throws when the type is already registered. */
  register(definition: BlockDefinition): void;
}

export function createBlockRegistry(definitions: readonly BlockDefinition[]): BlockRegistry {
  const byType = new Map<string, BlockDefinition>();

  const registry: BlockRegistry = {
    get: (type) => byType.get(type),
    types: () => [...byType.keys()],
    register(definition) {
      if (byType.has(definition.type)) {
        throw new Error(`The block type "${definition.type}" is already registered.`);
      }
      byType.set(definition.type, definition);
    },
  };

  for (const definition of definitions) registry.register(definition);
  return registry;
}

/** The registry of the app, with the built-in blocks. Modules register their own at startup. */
export const blockRegistry: BlockRegistry = createBlockRegistry([
  markdownBlock,
  separatorBlock,
  galleryBlock,
]);
