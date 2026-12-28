import type { ReactElement } from 'react';

import { Button } from '~/components/ui/button';

/**
 * The save button of a long form, kept in view at the bottom right of the content area while the
 * form scrolls. It sticks inside the form, so it stays within the content column (never under the
 * administration menu, never at the far edge of a wide window) and ends in its natural place after
 * the last field, so it never hides it.
 */
export function FloatingSaveButton({ saving }: { saving: boolean }): ReactElement {
  return (
    <div
      data-slot="floating-save"
      className="pointer-events-none sticky bottom-4 z-20 flex justify-end"
    >
      <Button
        type="submit"
        variant="accent"
        disabled={saving}
        className="pointer-events-auto shadow-lg"
      >
        {saving ? 'Enregistrement…' : 'Enregistrer'}
      </Button>
    </div>
  );
}
