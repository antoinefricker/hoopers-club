import { useEffect } from 'react';
import { toast } from 'sonner';

import { TOAST_DURATION } from '~/components/ui/sonner';

/** What an action tells the user once it is done. */
export type ActionResult = { ok: boolean; message: string };

// Results already shown, across mounts. A route can remount its screen while its `actionData`
// stays the same object (the edit forms are keyed on the saved version, and remount once the loader
// has revalidated), and a per-mount ref would show the same result a second time. Weak, so an old
// result is not kept alive.
const shownResults = new WeakSet<ActionResult>();

/**
 * Show the result of an action in a toast: green when it worked, red when it failed.
 *
 * It reacts to the identity of `result`: a re-render, a remount or a revalidation that keeps the
 * same object shows nothing more, and a second submit gives a new object, so it shows a new toast
 * even when the message is the same. Nothing is shown while `result` is empty (before any submit).
 */
export function useActionToast(result: ActionResult | null | undefined): void {
  useEffect(() => {
    // Not a ref: a ref starts empty on every mount, so a remount would show the result again.
    if (!result || shownResults.has(result)) return;
    shownResults.add(result);
    if (result.ok) toast.success(result.message, { duration: TOAST_DURATION.success });
    else toast.error(result.message, { duration: TOAST_DURATION.error });
  }, [result]);
}
