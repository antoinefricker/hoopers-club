// The payload of a save, checked before anything touches the database. It only checks the shape:
// the data of each block is validated by the definition of its type, when the layout is saved.
import { z } from 'zod';

import { ROLES } from '../access/types';
import { LayoutError } from './errors';
import type { SaveLayoutInput } from './types';

/** The largest payload of a save: 50 blocks of 20 000 characters fit with room to spare. */
export const MAX_LAYOUT_JSON_LENGTH = 2 * 1024 * 1024;

const blockSchema = z.union([
  z.strictObject({ id: z.uuid(), locked: z.literal(true) }),
  z.strictObject({
    id: z.uuid(),
    type: z.string().min(1).max(100),
    minRole: z.enum(ROLES),
    // `unknown` alone would let a block with no `data` through.
    data: z.custom<unknown>((value) => value !== undefined),
  }),
]);

export const saveLayoutInputSchema = z.strictObject({
  expectedVersion: z.int().positive(),
  blocks: z.array(blockSchema),
});

/**
 * Reads the JSON that the editor puts in its form field. A hosting route calls it with the
 * field's value (after rejecting a body above the limit) and gets a `LayoutError` for anything
 * that is too long, is not JSON or does not have the shape of a save.
 */
export function parseSaveLayoutInput(raw: string): SaveLayoutInput {
  if (raw.length > MAX_LAYOUT_JSON_LENGTH) throw new LayoutError('invalid_block_data');

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new LayoutError('invalid_block_data');
  }

  const parsed = saveLayoutInputSchema.safeParse(json);
  if (!parsed.success) throw new LayoutError('invalid_block_data');
  return parsed.data as SaveLayoutInput;
}
