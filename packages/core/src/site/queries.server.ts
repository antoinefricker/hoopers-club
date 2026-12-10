// Reads of the site settings. Anyone can read them: the public site shows them.
import { schema } from '@hoopers-club/db';

import type { Executor } from '../access/queries.server';
import { getImagesByIds } from '../media/queries.server';
import { headerTextColorOf } from './rules';
import type { SiteImage, SiteSettings } from './types';

const { siteSettings } = schema;

/**
 * The settings of the site. The table has one row, inserted by its migration, so a missing row
 * means the migration was not applied.
 */
export async function getSiteSettings(db: Executor): Promise<SiteSettings> {
  const [row] = await db.select().from(siteSettings);
  if (!row) throw new Error('The site_settings row is missing: apply the migrations.');

  const ids = [row.headerImageId, row.headerLogoId].filter((id): id is string => id !== null);
  const found = new Map((await getImagesByIds(db, ids)).map((image) => [image.id, image]));
  const imageOf = (id: string | null): SiteImage | null => {
    const image = id === null ? undefined : found.get(id);
    return image ? { id: image.id, altText: image.altText } : null;
  };

  return {
    title: row.title,
    headerColor: row.headerColor,
    headerTextColor: headerTextColorOf(row.headerColor, row.headerTextColor),
    headerTextColorChoice: row.headerTextColor,
    headerImage: imageOf(row.headerImageId),
    headerLogo: imageOf(row.headerLogoId),
    updatedAt: row.updatedAt,
  };
}
