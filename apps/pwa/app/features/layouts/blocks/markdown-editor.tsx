import { MAX_MARKDOWN_LENGTH } from '@hoopers-club/core/layouts/constants';
import { type ReactElement, useId, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Label } from '~/components/ui/label';

import type { BlockEditorProps } from '../block-ui';
import { MarkdownView } from './markdown-view';

const formatNumber = new Intl.NumberFormat('fr-FR');

/**
 * Markdown in a plain text field with a preview. The value stays plain markdown and the preview
 * is the very component that visitors get, so what is shown is what will be published.
 */
export function MarkdownEditor({ data, onChange, disabled }: BlockEditorProps): ReactElement {
  const id = useId();
  const [preview, setPreview] = useState(false);
  const markdown = (data as { markdown?: string }).markdown ?? '';

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>Texte</Label>
        <div className="flex gap-1">
          <Button
            type="button"
            size="xs"
            variant={preview ? 'ghost' : 'secondary'}
            aria-pressed={!preview}
            onClick={() => setPreview(false)}
          >
            Écrire
          </Button>
          <Button
            type="button"
            size="xs"
            variant={preview ? 'secondary' : 'ghost'}
            aria-pressed={preview}
            onClick={() => setPreview(true)}
          >
            Aperçu
          </Button>
        </div>
      </div>
      {preview ? (
        <div className="min-h-24 rounded-lg border p-3">
          {markdown.trim() === '' ? (
            <p className="text-sm text-muted-foreground">Rien à afficher pour le moment.</p>
          ) : (
            <MarkdownView data={{ markdown }} />
          )}
        </div>
      ) : (
        <textarea
          id={id}
          value={markdown}
          disabled={disabled}
          maxLength={MAX_MARKDOWN_LENGTH}
          rows={6}
          onChange={(event) => onChange({ markdown: event.target.value })}
          className="min-h-24 w-full rounded-lg border border-input bg-transparent p-2.5 font-mono text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        />
      )}
      <p className="text-xs text-muted-foreground">
        {formatNumber.format(markdown.length)} / {formatNumber.format(MAX_MARKDOWN_LENGTH)}{' '}
        caractères
      </p>
    </div>
  );
}
