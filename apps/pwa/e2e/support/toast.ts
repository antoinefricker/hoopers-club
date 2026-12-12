import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The toasts on the page. The feedback of an action is a toast, not a block in the page. With a
 * `text`, only the toasts that say it, so that an older toast still on screen does not get in the
 * way. A toast carries its status in `data-type`.
 */
export function toasts(page: Page, text?: string | RegExp, status?: 'success' | 'error'): Locator {
  let found = page.locator('[data-sonner-toast]');
  if (status) found = found.and(page.locator(`[data-type="${status}"]`));
  return text === undefined ? found : found.filter({ hasText: text });
}

/**
 * Closes the toasts on screen. A toast stays for a few seconds, so before an action whose answer
 * is checked by its text, close the older ones: an earlier toast with the same text would pass
 * the check before the action answered.
 */
export async function dismissToasts(page: Page): Promise<void> {
  // The front toast first: the others are stacked behind it. Its close button shows on hover.
  for (let left = await toasts(page).count(); left > 0; left = await toasts(page).count()) {
    const front = toasts(page).first();
    await front.hover();
    await front.locator('[data-close-button]').click();
    await expect(toasts(page)).toHaveCount(left - 1);
  }
}
