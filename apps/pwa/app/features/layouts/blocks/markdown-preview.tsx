import type { ReactElement } from 'react';

import { MarkdownView } from './markdown-view';
import { PreviewEmpty } from './preview-empty';

/** The text as visitors read it; an empty text has nothing to show. */
export function MarkdownPreview({ data }: { data: unknown }): ReactElement {
  const markdown = (data as { markdown?: string } | null)?.markdown ?? '';
  if (markdown.trim() === '') return <PreviewEmpty />;
  return <MarkdownView data={{ markdown }} />;
}
