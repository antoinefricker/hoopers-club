import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

type SiteHeaderProps = {
  title: string;
  /** `#rrggbb`: the colour of the header. */
  color: string;
  /** `#ffffff` or `#000000`: whichever is readable on `color`, from `readableTextColor`. */
  textColor: string;
  /** The picture behind the header, under a layer of `color`. */
  bannerSrc: string | null;
  /** The logo before the title. It is decoration: the title says the name of the site. */
  logoSrc: string | null;
  /** When set, the title and the logo link there (the public site links to the home page). */
  href?: string;
  /** A place after the title, for the menu of the site. */
  children?: ReactNode;
};

/**
 * The header of the site: a colour, an optional banner under a 70% layer of that colour, an
 * optional logo and the title. The public site and the preview of the administration both draw it,
 * so that what an admin sees is what visitors get.
 */
export function SiteHeader({
  title,
  color,
  textColor,
  bannerSrc,
  logoSrc,
  href,
  children,
}: SiteHeaderProps): ReactElement {
  const content = (
    <>
      {logoSrc && <img src={logoSrc} alt="" className="h-10 w-auto max-w-40 object-contain" />}
      <span className="text-xl font-bold">{title}</span>
    </>
  );

  return (
    <header
      data-site-header
      className="relative isolate"
      style={{ backgroundColor: color, color: textColor }}
    >
      {bannerSrc && (
        // The picture is clipped here and not on the header, so that the sub-menus of the site can
        // open below the header.
        <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
          <img
            src={bannerSrc}
            alt=""
            data-site-header-banner
            className="absolute inset-0 h-full w-full object-cover"
          />
          {/* The colour over the picture is what keeps the title readable. */}
          <div
            data-site-header-layer
            className="absolute inset-0"
            style={{ backgroundColor: color, opacity: 0.7 }}
          />
        </div>
      )}
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-6">
        {href ? (
          <Link to={href} className="flex items-center gap-3" style={{ color: 'inherit' }}>
            {content}
          </Link>
        ) : (
          <div className="flex items-center gap-3">{content}</div>
        )}
        {children}
      </div>
    </header>
  );
}
