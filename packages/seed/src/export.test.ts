import { blockRegistry } from '@hoopers-club/core/layouts/registry';
import { describe, expect, it } from 'vitest';

import { assertNotProduction } from './env';
import { SEEDED_BLOCK_TYPES } from './files';

describe('block types', () => {
  it('has a mapping for every registered block type', () => {
    for (const type of blockRegistry.types()) {
      expect(SEEDED_BLOCK_TYPES, `Add "${type}" to the demo export and import.`).toContain(type);
    }
  });
});

describe('production guard', () => {
  it('refuses to run in production', () => {
    expect(() => assertNotProduction({ NODE_ENV: 'production' }, 'The demo import')).toThrow(
      /does not run in production/,
    );
    expect(() => assertNotProduction({}, 'The demo import')).not.toThrow();
  });
});
