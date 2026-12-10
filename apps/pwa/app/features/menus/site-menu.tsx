import type { PublicMenuItem } from '@hoopers-club/core/menus/types';
import { ChevronDownIcon, MenuIcon, XIcon } from 'lucide-react';
import { type ReactElement, useEffect, useId, useState } from 'react';

import { MenuLink } from './menu-link';

type SiteMenuProps = {
  items: PublicMenuItem[];
  /** The colours of the header, which the sub-menus take. */
  color: string;
  textColor: string;
};

const linkClass =
  'rounded-sm px-1 py-1 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 aria-[current=page]:font-bold aria-[current=page]:underline';

/**
 * The main menu, in the header. A parent with children opens them as a disclosure (a button that
 * says whether they are shown), so it works by keyboard and by touch, not by hover. On a small
 * screen the whole menu is behind a « Menu » button. Escape closes what is open.
 */
export function SiteMenu({ items, color, textColor }: SiteMenuProps): ReactElement | null {
  const ids = useId();
  const [open, setOpen] = useState(false);
  const [openItem, setOpenItem] = useState<string | null>(null);

  // Escape closes what is open, wherever the focus is.
  useEffect(() => {
    if (!open && openItem === null) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpenItem(null);
      setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, openItem]);

  if (items.length === 0) return null;

  return (
    <nav
      aria-label="Navigation principale"
      className="ml-auto flex flex-col items-end md:flex-row md:items-center"
    >
      <button
        type="button"
        className="inline-flex items-center gap-2 rounded-md border border-current px-3 py-1.5 text-sm font-medium md:hidden"
        aria-expanded={open}
        aria-controls={`${ids}-list`}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? (
          <XIcon aria-hidden="true" className="size-4" />
        ) : (
          <MenuIcon aria-hidden="true" className="size-4" />
        )}
        Menu
      </button>
      {/* Hidden on a small screen until the button opens it; always shown from `md` up. The class
          and not the `hidden` attribute: the base styles force the attribute, and `md:flex` would not win. */}
      <ul
        id={`${ids}-list`}
        className={`${open ? 'grid' : 'hidden'} w-full gap-1 py-2 text-right md:flex md:w-auto md:items-center md:gap-4 md:py-0 md:text-left`}
      >
        {items.map((item) => {
          const submenuId = `${ids}-${item.id}`;
          const expanded = openItem === item.id;
          return (
            <li
              key={item.id}
              className="relative flex flex-wrap items-center justify-end gap-1 md:justify-start"
            >
              {item.href !== null && (
                <MenuLink item={{ ...item, href: item.href }} className={linkClass} />
              )}
              {item.children.length > 0 && (
                <>
                  <button
                    type="button"
                    className={`inline-flex items-center gap-1 ${linkClass}`}
                    aria-expanded={expanded}
                    aria-controls={submenuId}
                    aria-label={
                      item.href === null ? undefined : `Afficher les sous-éléments de ${item.label}`
                    }
                    onClick={() => setOpenItem(expanded ? null : item.id)}
                  >
                    {item.href === null && item.label}
                    <ChevronDownIcon aria-hidden="true" className="size-4" />
                  </button>
                  <ul
                    id={submenuId}
                    style={{ backgroundColor: color, color: textColor }}
                    className={`${expanded ? 'grid' : 'hidden'} w-full gap-1 rounded-md p-2 text-right md:absolute md:top-full md:left-0 md:z-20 md:w-max md:min-w-48 md:text-left md:shadow-lg`}
                  >
                    {item.children.map((child) => (
                      <li key={child.id}>
                        {child.href !== null ? (
                          <MenuLink
                            item={{ ...child, href: child.href }}
                            className={`block ${linkClass}`}
                          />
                        ) : (
                          <span className="px-1 py-1">{child.label}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {item.href === null && item.children.length === 0 && (
                <span className="px-1 py-1">{item.label}</span>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
