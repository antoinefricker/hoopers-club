// The write of the site settings: one update of the one row, by an admin.
import { type Database, schema } from '@hoopers-club/db';
import { eq } from 'drizzle-orm';

import { FOREIGN_KEY_VIOLATION, isConstraintViolation } from '../access/errors';
import { type Executor, getActor } from '../access/queries.server';
import { getImage } from '../media/queries.server';
import { SiteError } from './errors';
import { getSiteSettings } from './queries.server';
import { canManageSiteSettings } from './rules';
import { parseSiteSettingsInput } from './schemas';
import type { SiteSettings } from './types';

const { siteSettings } = schema;

/** An image of the header must exist and be public: it is shown to every visitor. */
async function requirePublicImage(db: Executor, imageId: string | null) {
  if (imageId === null) return;
  const image = await getImage(db, imageId);
  if (!image || image.minRole !== 'public') throw new SiteError('header_image_not_public');
}

/**
 * Saves the title, the colour, the text colour and the two images of the header, and returns the saved settings.
 * Only a global admin may, and the actor is loaded again here: whatever the caller checked, the
 * rule is applied to the account as it is now. The check comes before the input is read, so
 * someone who may not change the settings learns nothing about what is wrong with their input.
 * The row is written with one statement, so two saves at once end as one of them, never a mix.
 */
export async function updateSiteSettings(
  db: Database,
  actorId: string,
  rawInput: unknown,
): Promise<SiteSettings> {
  return db.transaction(async (tx) => {
    const actor = await getActor(tx, actorId);
    if (!actor || !canManageSiteSettings(actor)) throw new SiteError('forbidden');

    const input = parseSiteSettingsInput(rawInput);
    await requirePublicImage(tx, input.headerImageId);
    await requirePublicImage(tx, input.headerLogoId);

    try {
      await tx
        .update(siteSettings)
        .set({
          title: input.title,
          headerColor: input.headerColor,
          headerTextColor: input.headerTextColor,
          headerImageId: input.headerImageId,
          headerLogoId: input.headerLogoId,
          updatedAt: new Date(),
          updatedBy: actorId,
        })
        .where(eq(siteSettings.id, 1));
    } catch (error) {
      // An image deleted since the check above.
      if (isConstraintViolation(error, FOREIGN_KEY_VIOLATION)) {
        throw new SiteError('header_image_not_public');
      }
      throw error;
    }
    return getSiteSettings(tx);
  });
}
