// Zod schemas of the site settings, shared by the form and the mutation.
import { z } from 'zod';

import { SiteError } from './errors';
import { normalizeHexColor } from './rules';

export const SITE_TITLE_MAX_LENGTH = 80;

/** The title of the site: trimmed, inner spaces collapsed to one, 1 to 80 characters. */
export const siteTitleSchema = z
  .string({ error: 'Saisissez un titre.' })
  .transform((value) => value.trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(1, { error: 'Saisissez un titre.' })
      .max(SITE_TITLE_MAX_LENGTH, { error: 'Le titre ne doit pas dépasser 80 caractères.' }),
  );

const TEXT_COLOR_MESSAGE =
  'Choisissez une couleur de texte au format #rrggbb, par exemple #ffffff.';

/** The colour of the header: `#rgb` or `#rrggbb` in any case, stored as `#rrggbb` in lower case. */
export const headerColorSchema = z
  .string({ error: 'Choisissez une couleur au format #rrggbb, par exemple #18181b.' })
  .transform((value) => normalizeHexColor(value.trim()) ?? '')
  .pipe(
    z.string().min(1, { error: 'Choisissez une couleur au format #rrggbb, par exemple #18181b.' }),
  );

/**
 * The text colour of the header: a colour like `headerColorSchema` takes, or `null` for the colour
 * that is computed from the background. An empty text is not `null`: the form sends `null` itself.
 */
export const headerTextColorSchema = z
  .string({ error: TEXT_COLOR_MESSAGE })
  .transform((value) => normalizeHexColor(value.trim()) ?? '')
  .pipe(z.string().min(1, { error: TEXT_COLOR_MESSAGE }))
  .nullable();

/**
 * What an admin gives to change the settings. The two image fields are required, `null` meaning
 * no image, and the same for the text colour (`null` is the computed one), so that a request that
 * leaves one out cannot clear it by accident.
 */
export const siteSettingsInputSchema = z.strictObject({
  title: siteTitleSchema,
  headerColor: headerColorSchema,
  headerTextColor: headerTextColorSchema,
  headerImageId: z.uuid({ error: 'Image invalide.' }).nullable(),
  headerLogoId: z.uuid({ error: 'Image invalide.' }).nullable(),
});

export type SiteSettingsInput = z.infer<typeof siteSettingsInputSchema>;

/** Reads the input of the mutation: the clean values, or a `SiteError` with `invalid_input`. */
export function parseSiteSettingsInput(raw: unknown): SiteSettingsInput {
  const parsed = siteSettingsInputSchema.safeParse(raw);
  if (!parsed.success) throw new SiteError('invalid_input');
  return parsed.data;
}
