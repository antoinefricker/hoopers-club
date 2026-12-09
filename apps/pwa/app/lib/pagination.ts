/** A page number, or a gap standing for the pages that are not listed. */
export type PageItem = number | 'gap';

/**
 * The page numbers to show: the first and last pages and the current one with its neighbours.
 * A gap of a single page is filled with that page, since "…" would not be shorter.
 */
export function pageItems(page: number, pageCount: number): PageItem[] {
  const shown = new Set(
    [1, page - 1, page, page + 1, pageCount].filter((n) => n >= 1 && n <= pageCount),
  );
  const pages = [...shown].sort((a, b) => a - b);

  const items: PageItem[] = [];
  pages.forEach((current, index) => {
    const previous = pages[index - 1];
    if (previous !== undefined) {
      if (current - previous === 2) items.push(previous + 1);
      else if (current - previous > 2) items.push('gap');
    }
    items.push(current);
  });
  return items;
}
