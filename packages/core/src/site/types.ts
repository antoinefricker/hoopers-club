/** A library image that the header uses: what the public site needs to show it. */
export type SiteImage = {
  id: string;
  /** The alternative text of the library, for a screen that shows the image with a description. */
  altText: string;
};

/** The settings of the public site, as the header and the admin form read them. */
export type SiteSettings = {
  title: string;
  /** `#rrggbb`, lower case. */
  headerColor: string;
  /** White or black, whichever is readable on `headerColor`. */
  headerTextColor: '#ffffff' | '#000000';
  /** The banner behind the header, or null. */
  headerImage: SiteImage | null;
  /** The logo next to the title, or null. */
  headerLogo: SiteImage | null;
  updatedAt: Date;
};
