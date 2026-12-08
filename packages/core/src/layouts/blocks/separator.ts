import { z } from 'zod';

import type { BlockDefinition } from '../registry';

const dataSchema = z.strictObject({});

export type SeparatorData = z.infer<typeof dataSchema>;

/** A horizontal line between two blocks. It has no content. */
export const separatorBlock: BlockDefinition<SeparatorData> = {
  type: 'separator',
  label: 'Séparateur',
  dataSchema,
  initialData: () => ({}),
  imageIds: () => [],
};
