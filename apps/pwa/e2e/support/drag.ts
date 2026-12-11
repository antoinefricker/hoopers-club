import { expect, type Locator, type Page } from '@playwright/test';

type DragOptions = {
  /** The handle that is taken. */
  handle: Locator;
  /** The row that holds the handle: it is marked with its accent edge while it is dragged. */
  row: Locator;
  /** The row to drop onto; the row itself when it is only moved sideways. */
  target?: Locator;
  /** Drop below the middle of the target (the default) or above it. */
  below?: boolean;
  /** How far to the right, in pixels: one level is 24px. */
  sideways?: number;
};

/**
 * Drags a handle of a tree list (the pages, the items of a menu) with the mouse, in small steps. It
 * waits until the row is really being dragged before it moves, and lets go once the move is done.
 */
export async function dragByHandle(
  page: Page,
  { handle, row, target, below = true, sideways = 0 }: DragOptions,
) {
  await handle.scrollIntoViewIfNeeded();
  const handleBox = (await handle.boundingBox())!;
  const targetBox = target ? (await target.boundingBox())! : null;

  const startX = handleBox.x + handleBox.width / 2;
  const startY = handleBox.y + handleBox.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  // The drag starts after a few pixels: the row is then marked with its accent edge.
  await page.mouse.move(startX + 6, startY, { steps: 3 });
  await expect(row).toHaveClass(/--color-brand/);

  const targetY = targetBox
    ? below
      ? targetBox.y + targetBox.height - 4
      : targetBox.y + 4
    : startY;
  await page.mouse.move(startX + sideways, targetY, { steps: 20 });
  await page.mouse.up();
  // The drag and drop library swallows the first click for a few milliseconds after a drop, so that
  // letting go over a button does not press it. A person cannot click that fast, a test can.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
}
