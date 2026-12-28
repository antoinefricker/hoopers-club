import type { ReactElement } from 'react';

/** What the preview of a block shows when the public view would render nothing at all. */
export function PreviewEmpty({ children }: { children?: string }): ReactElement {
  return (
    <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
      {children ?? 'Bloc vide : passez en mode édition pour le remplir.'}
    </p>
  );
}
