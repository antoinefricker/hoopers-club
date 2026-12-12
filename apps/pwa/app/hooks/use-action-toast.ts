import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

import { TOAST_DURATION } from '~/components/ui/sonner';

/** What an action tells the user once it is done. */
export type ActionResult = { ok: boolean; message: string };

/**
 * Show the result of an action in a toast: green when it worked, red when it failed.
 *
 * It reacts to the identity of `result`: a re-render or a revalidation that keeps the same object
 * shows nothing more, and a second submit gives a new object, so it shows a new toast even when
 * the message is the same. Nothing is shown while `result` is empty (before any submit).
 */
export function useActionToast(result: ActionResult | null | undefined): void {
  // A ref, not state: it survives the double effect of Strict Mode, which would show it twice.
  const shown = useRef<ActionResult | null>(null);

  useEffect(() => {
    if (!result || shown.current === result) return;
    shown.current = result;
    if (result.ok) toast.success(result.message, { duration: TOAST_DURATION.success });
    else toast.error(result.message, { duration: TOAST_DURATION.error });
  }, [result]);
}
