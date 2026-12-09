import type { LayoutErrorCode } from '@hoopers-club/core/layouts/errors';
import { describe, expect, it } from 'vitest';

import { layoutErrorMessage } from './layout-errors';

const CODES: LayoutErrorCode[] = [
  'not_found',
  'forbidden',
  'conflict',
  'unknown_block_type',
  'block_type_disabled',
  'invalid_block_data',
  'too_many_blocks',
  'duplicate_block_id',
  'image_not_allowed',
  'locked_block',
  'duplicate_rule',
  'invalid_rule',
];

describe('layoutErrorMessage', () => {
  it('has a French sentence for every code', () => {
    for (const code of CODES) {
      const message = layoutErrorMessage(code, 'insufficient_role');

      expect(message.length).toBeGreaterThan(10);
      expect(message).toMatch(/[.»]$/);
    }
  });

  it('tells someone who lost a race to reload', () => {
    expect(layoutErrorMessage('conflict')).toBe(
      'Cette mise en page a été modifiée par une autre personne. Rechargez la page pour voir ses changements.',
    );
  });

  it('gives a different sentence for each reason a rule refused', () => {
    const messages = (['insufficient_role', 'out_of_scope', 'above_own_rank'] as const).map(
      (reason) => layoutErrorMessage('forbidden', reason),
    );

    expect(new Set(messages).size).toBe(3);
  });

  it('names the number of blocks allowed', () => {
    expect(layoutErrorMessage('too_many_blocks')).toContain('50');
  });
});
