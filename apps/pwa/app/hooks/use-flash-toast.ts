import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';

import { TOAST_DURATION } from '~/components/ui/sonner';

/**
 * Show a confirmation that arrives in the address (`?deleted=1` after a redirect) in a success
 * toast, once, then remove its search parameter so that a reload does not show it again.
 *
 * `param` is the search parameter to remove. Nothing is shown while `message` is empty.
 */
export function useFlashToast(message: string | null | undefined, param: string): void {
  const [, setSearchParams] = useSearchParams();
  // A ref, not state: it survives the double effect of Strict Mode, which would show it twice.
  const shown = useRef(false);

  useEffect(() => {
    if (!message || shown.current) return;
    shown.current = true;
    toast.success(message, { duration: TOAST_DURATION.success });
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(param);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  }, [message, param, setSearchParams]);
}
