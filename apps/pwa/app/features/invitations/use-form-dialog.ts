import { useState } from 'react';
import { useFetcher } from 'react-router';

import { type ActionResult, useActionToast } from '~/hooks/use-action-toast';

/**
 * The state of a dialog that posts a form with a fetcher. A success is a toast and closes the
 * dialog, because the page behind can be read once it is closed. A failure is told inside the
 * dialog, because the page behind cannot be read, and it is not shown again when the dialog opens
 * anew.
 */
export function useFormDialog() {
  const fetcher = useFetcher<ActionResult>();
  const [open, setOpen] = useState(false);
  // The answers already dealt with: a success that closed the dialog, or a failure that was shown.
  const [handled, setHandled] = useState<ActionResult | undefined>(undefined);
  const result = fetcher.data;

  useActionToast(result?.ok ? result : undefined);
  if (result?.ok && result !== handled) {
    setHandled(result);
    setOpen(false);
  }

  const failure = result && !result.ok && result !== handled ? result : undefined;

  return {
    fetcher,
    open,
    failure,
    onOpenChange: (next: boolean) => {
      if (next) setHandled(result);
      setOpen(next);
    },
  };
}
