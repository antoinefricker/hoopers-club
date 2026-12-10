import type { PublicMenuItem } from '@hoopers-club/core/menus/types';
import type { ReactElement } from 'react';
import { Link, useLocation } from 'react-router';

/** The path without a trailing slash, so that `/club/` and `/club` are the same address. */
const plain = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);

type MenuLinkProps = {
  item: Pick<PublicMenuItem, 'label' | 'href' | 'external'> & { href: string };
  className?: string;
};

/**
 * The link of an item. An address outside the site opens in a new tab and says so; the item of
 * the page being shown is marked as the current one.
 */
export function MenuLink({ item, className }: MenuLinkProps): ReactElement {
  const { pathname } = useLocation();

  if (item.external) {
    return (
      <a
        href={item.href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        style={{ color: 'inherit' }}
      >
        {item.label} <span className="sr-only">(s’ouvre dans un nouvel onglet)</span>
      </a>
    );
  }
  return (
    <Link
      to={item.href}
      aria-current={plain(item.href) === plain(pathname) ? 'page' : undefined}
      className={className}
      style={{ color: 'inherit' }}
    >
      {item.label}
    </Link>
  );
}
