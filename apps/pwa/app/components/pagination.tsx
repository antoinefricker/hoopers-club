import { Link } from 'react-router';

import { pageItems } from '~/lib/pagination';

import { Button } from './ui/button';

type PaginationProps = {
  /** The current page, from 1. */
  page: number;
  pageSize: number;
  total: number;
  /** What is counted, capitalized: "Images" gives "Images 1 à 24 sur 53". */
  itemsLabel: string;
  /** The address of a page, keeping the search and the filters. */
  hrefFor?: (page: number) => string;
  /** Where the page is not in the address (a dialog): the page numbers are buttons that call it. */
  onPageChange?: (page: number) => void;
};

/** The count of what is shown and the numbered links to the pages of a list. */
export function Pagination({
  page,
  pageSize,
  total,
  itemsLabel,
  hrefFor,
  onPageChange,
}: PaginationProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const firstShown = (page - 1) * pageSize + 1;
  const lastShown = Math.min(page * pageSize, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">
        {total > 0 && `${itemsLabel} ${firstShown} à ${lastShown} sur ${total}`}
      </p>
      <nav aria-label="Pagination" className="flex flex-wrap items-center justify-end gap-3">
        <ul className="flex flex-wrap items-center gap-1">
          {pageItems(page, pageCount).map((item, index) => (
            <li key={item === 'gap' ? `gap-${index}` : item}>
              {item === 'gap' ? (
                <span aria-hidden="true" className="px-2 text-muted-foreground">
                  …
                </span>
              ) : onPageChange ? (
                <Button
                  type="button"
                  variant={item === page ? 'default' : 'ghost'}
                  size="sm"
                  aria-label={`Page ${item}`}
                  aria-current={item === page ? 'page' : undefined}
                  onClick={() => onPageChange(item)}
                >
                  {item}
                </Button>
              ) : (
                <Button asChild variant={item === page ? 'default' : 'ghost'} size="sm">
                  <Link
                    to={hrefFor?.(item) ?? '#'}
                    aria-label={`Page ${item}`}
                    aria-current={item === page ? 'page' : undefined}
                  >
                    {item}
                  </Link>
                </Button>
              )}
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
