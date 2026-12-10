# Site settings

Reference for the settings of the public site: the header, made of a title, a colour, an optional text colour and two optional images. The domain code is in `packages/core/src/site/`, the screen in `apps/pwa/app/features/site/` and the route in `apps/pwa/app/routes/admin.entete.tsx`. The images come from the library described in [media-routes.md](media-routes.md).

## Data model

Table `site_settings` (`packages/db/src/schema/site.ts`, migrations `0009_site_settings.sql` and `0010_site_text_color.sql`). It holds exactly one row, inserted by the migration, so a fresh install has a header and the code never creates the row.

| Column                     | Meaning                                                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `id`                       | Always `1`: a check constraint (`site_settings_singleton`) refuses any other row.                                 |
| `title`                    | The title of the site, 1 to 80 characters (check constraint). Starts as `HoopersClub`.                            |
| `header_color`             | `#rrggbb` in lower case (check constraint). Starts as `#18181b`.                                                  |
| `header_text_color`        | The text colour an admin chose, `#rrggbb` in lower case (check constraint), or null: the colour is then computed. |
| `header_image_id`          | The banner, or null. `restrict`: an image the header uses cannot be deleted from under it.                        |
| `header_logo_id`           | The logo, or null. `restrict`, like the banner. The same image may be both.                                       |
| `updated_at`, `updated_by` | When the row was last saved and by whom; `updated_by` is set to null if that account is deleted.                  |

The default values live in the migration, which `packages/db` cannot import from the core. A test in `packages/core` (`site.server.test.ts`) reads the migration and checks that it holds `DEFAULT_HEADER_COLOR` and the default title.

## Who can change it

Only a **global `admin`** (`canManageSiteSettings`). An admin limited to a scope, a manager or anyone below cannot. Everyone reads the settings, since the public site shows them.

- `updateSiteSettings(db, actorId, input)` loads the actor again, checks the rule, and only then reads the input, so someone who may not change the settings learns nothing about what is wrong with their input (`forbidden` comes before `invalid_input`).
- The route `/admin/entete` applies the same rule when it loads and when it saves, so a scoped admin gets a 403 instead of a form that cannot be saved.
- There is no version number: the last write wins. Two saves at the same time end as one of them, never as a mix of the two, because the row is written with one statement.

## Input and errors

`siteSettingsInputSchema` is a strict object with five required fields, so a request that leaves out an image field cannot clear it by accident (`null` means no image, or no chosen text colour):

- `title`: trimmed, runs of spaces collapsed to one, 1 to 80 characters.
- `headerColor`: `#rgb` or `#rrggbb` in any case, stored as `#rrggbb` in lower case; a name such as `red` is refused.
- `headerTextColor`: the same kinds of colour, or `null` for the computed one. An empty text is refused (the route turns an empty field into `null`).
- `headerImageId`, `headerLogoId`: a UUID or `null`.

`SiteError` has three codes, and the web app maps each to a French message (`features/site/site-errors.ts`):

| Code                      | Status | When                                                           |
| ------------------------- | ------ | -------------------------------------------------------------- |
| `forbidden`               | `403`  | The actor is not a global admin, or does not exist.            |
| `invalid_input`           | `422`  | A field does not match its schema, or there is an unknown key. |
| `header_image_not_public` | `422`  | An image does not exist, or its `minRole` is not `public`.     |

A refused change leaves the row as it was: the checks and the write are one transaction.

## The images

Every visitor sees the header, so its two images must be **public**, like the share image of a page. The rules hold on both sides:

- `updateSiteSettings` refuses an image that is missing or not public (`header_image_not_public`); if an image is deleted between the check and the write, the foreign key gives the same code.
- `siteImageUsage` in `packages/core/src/media/usage.server.ts` tells, for each image, whether the header uses it as the banner, the logo or both. `updateImage` refuses to restrict such an image (`used_by_site`, `409`) and `deleteImage` refuses to delete it (`in_use` with `site` set). The messages name the header (« utilisée dans l’en-tête du site »).
- Once the header no longer uses an image, it can be restricted or deleted again.

The picker of the screen is the one of the gallery editor, in its public-only mode: a restricted image is listed but cannot be chosen, and « Aucune image » removes one.

## The text colour

By default the text colour is **computed**. `readableTextColor(background)` (`packages/core/src/site/rules.ts`) is a pure function: it returns `#ffffff` or `#000000`, whichever has the higher WCAG contrast ratio with the background. Whatever the background, the ratio is at least 4.5, the level WCAG asks of normal text; a test checks it on a grid of 5832 colours. The switch happens near a relative luminance of 0.179 (`#777777` gets black, `#595959` gets white).

An admin can instead **choose** a text colour (`header_text_color`). `headerTextColorOf(background, chosen)` is the one rule that says which is used: the chosen colour as it is, else the computed one. `getSiteSettings` returns both `headerTextColor` (the one the header uses) and `headerTextColorChoice` (what was chosen, or null), so the form starts from the choice and the public site from the first.

A chosen colour is **never refused for its contrast**: the form warns under the field (« Contraste faible (2,1:1) … »), with the ratio from `contrastRatio` and the level from `isReadableOn` (`MIN_TEXT_CONTRAST`, 4.5), and the save goes through. The button « Automatique » empties the field, which goes back to the computed colour. The preview uses the same rule with what is typed.

## What the public site shows

`apps/pwa/app/routes/_public.tsx` is the layout route of the public pages. Its loader calls `getSiteSettings`, and it renders `SiteHeader` above the page, with the main menu in its slot, and the footer under it. The admin, the sign-in pages and the error pages are outside it and have no header.

`SiteHeader` (`features/site/site-header.tsx`) is also what the preview of the admin form draws, so the preview is the header:

- the colour is the background, and it shows while a banner loads;
- the banner, when set, is an `<img>` behind the header (`/medias/:id/1600`) with a layer of the same colour at 70% opacity over it, so the computed text colour stays readable over any picture;
- the logo, when set, is `/medias/:id/320` with an empty `alt`: it sits next to the title, which says the same thing;
- the title is a link to `/`, in the text colour;
- `children` is a place after the title, filled by the main menu (see [menus.md](menus.md)).

The site title also replaces the old `SITE_NAME` constant: the tab title is `<page> – <site title>`, `og:site_name` is the site title, and so are the home placeholder and the title of the 404 page. They read it from the data of the layout (`siteTitleOf(matches)` in `features/pages/seo.ts`). When the layout did not load, as on an error page, the tags fall back to `HoopersClub`, the title of a fresh install.

Public pages carry no cache headers today, so reading the one-row table on each request changes nothing about caching.

## Tests

- Rules: `packages/core/src/site/rules.test.ts`; schemas: `schemas.test.ts`; the module with a database: `site.server.test.ts`; the table: `packages/db/src/schema/site.test.ts`; the guards in the library: `media.server.test.ts` and `apps/pwa/app/features/media/media-errors.test.ts`.
- The screen, the header, the route and the layout: `apps/pwa/app/features/site/*.test.tsx`, `test/routes/admin.entete.test.ts` and `test/routes/public-layout.test.tsx`. End to end: `e2e/site-header.spec.ts`.
- The row is shared by every test file and files run in parallel, so the files that change it (the site module, the media module) take a lock first (`test-site-settings-lock.ts`) and put the row back as they found it; the schema tests of `packages/db` work on a scratch copy of the table, and the e2e fixture `siteSettings` starts each test from the default header and restores the row.
