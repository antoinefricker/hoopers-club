import { afterEach, beforeEach, vi } from 'vitest';

const HEIGHT = 100;

/**
 * jsdom has no layout: every rectangle is empty, so the keyboard drag of `@dnd-kit` has nothing
 * to compare. Call this in a test file to stack the blocks of the layout editor (the `li` whose
 * label starts with "Bloc") one under the other, in their DOM order.
 */
export function stubBlockRects(): void {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const index = this.matches('li[aria-label^="Bloc"]')
        ? Array.from(this.parentElement?.children ?? []).indexOf(this)
        : 0;
      const top = index * HEIGHT;
      return {
        x: 0,
        y: top,
        top,
        bottom: top + HEIGHT,
        left: 0,
        right: 300,
        width: 300,
        height: HEIGHT,
        toJSON: () => ({}),
      };
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
}
