import { MAX_MARKDOWN_LENGTH } from '@hoopers-club/core/layouts/constants';
import { type ReactElement, useId } from 'react';

import { Label } from '~/components/ui/label';

import type { BlockEditorProps } from '../block-ui';

const formatNumber = new Intl.NumberFormat('fr-FR');

/** Markdown in a plain text field. The preview of the block is the card's preview mode. */
export function MarkdownEditor({ data, onChange, disabled }: BlockEditorProps): ReactElement {
  const id = useId();
  const markdown = (data as { markdown?: string }).markdown ?? '';

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Texte</Label>
      <textarea
        id={id}
        value={markdown}
        disabled={disabled}
        maxLength={MAX_MARKDOWN_LENGTH}
        rows={6}
        onChange={(event) => onChange({ markdown: event.target.value })}
        className="min-h-24 w-full rounded-lg border border-input bg-transparent p-2.5 font-mono text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
      />
      <p className="text-xs text-muted-foreground">
        {formatNumber.format(markdown.length)} / {formatNumber.format(MAX_MARKDOWN_LENGTH)}{' '}
        caractères
      </p>
    </div>
  );
}
