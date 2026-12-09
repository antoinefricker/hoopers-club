import { z } from 'zod';

import { MAX_MARKDOWN_LENGTH } from '../constants';
import type { BlockDefinition } from '../registry';

const dataSchema = z.strictObject({
  markdown: z.string({ error: 'Saisissez un texte.' }).max(MAX_MARKDOWN_LENGTH, {
    error: 'Le texte ne doit pas dépasser 20 000 caractères.',
  }),
});

export type MarkdownData = z.infer<typeof dataSchema>;

/** A text written in markdown. It is sanitized when rendered, see the web app. */
export const markdownBlock: BlockDefinition<MarkdownData> = {
  type: 'markdown',
  label: 'Texte',
  dataSchema,
  initialData: () => ({ markdown: '' }),
  imageIds: () => [],
};
