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
  /** The text colour that the header uses: the chosen one, else white or black from `headerColor`. */
  headerTextColor: string;
  /** The text colour that an admin chose, or null when it is computed. The form starts from it. */
  headerTextColorChoice: string | null;
  /** The banner behind the header, or null. */
  headerImage: SiteImage | null;
  /** The logo next to the title, or null. */
  headerLogo: SiteImage | null;
  updatedAt: Date;
};
