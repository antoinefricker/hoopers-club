import { screen, waitFor } from '@testing-library/react';

/** The toasts on screen, oldest first. They live in the `Toaster` that `test/setup.ts` mounts. */
export const getToasts = (): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-sonner-toast]'));

/** The one toast on screen. Fails when there is none, or more than one. */
export function getToast(): HTMLElement {
  const toasts = getToasts();
  if (toasts.length !== 1) throw new Error(`Expected one toast, found ${toasts.length}.`);
  return toasts[0]!;
}

/** Waits for the toast: it is shown by an effect, after the action answered. */
export const findToast = (): Promise<HTMLElement> => waitFor(getToast);

/** The toast that says `text`, found among several. */
export const findToastWith = async (text: string | RegExp): Promise<HTMLElement> =>
  (await screen.findByText(text)).closest<HTMLElement>('[data-sonner-toast]')!;
