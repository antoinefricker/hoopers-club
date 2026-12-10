import type { PublicMenuItem } from '@hoopers-club/core/menus/types';
import type { ReactElement } from 'react';

import { MenuLink } from '../menus/menu-link';

type SiteFooterProps = {
  items: PublicMenuItem[];
  /** The colours of the header: the footer takes them, so that the two bands match. */
  color: string;
  textColor: string;
};

const linkClass =
  'underline-offset-4 hover:underline aria-[current=page]:font-bold aria-[current=page]:underline';

/**
 * The footer of the public site: the links of the footer menu. A parent shows its children under
 * it, with no disclosure. A footer with no item is not drawn.
 */
export function SiteFooter({ items, color, textColor }: SiteFooterProps): ReactElement | null {
  if (items.length === 0) return null;

  return (
    <footer data-site-footer style={{ backgroundColor: color, color: textColor }}>
      <nav aria-label="Pied de page" className="mx-auto max-w-5xl px-4 py-6">
        <ul className="flex flex-wrap items-start gap-x-8 gap-y-4 text-sm">
          {items.map((item) => (
            <li key={item.id} className="grid gap-1">
              {item.href !== null ? (
                <MenuLink item={{ ...item, href: item.href }} className={linkClass} />
              ) : (
                <span className="font-semibold">{item.label}</span>
              )}
              {item.children.length > 0 && (
                <ul className="grid gap-1">
                  {item.children.map((child) => (
                    <li key={child.id}>
                      {child.href !== null ? (
                        <MenuLink item={{ ...child, href: child.href }} className={linkClass} />
                      ) : (
                        child.label
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
