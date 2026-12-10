# Plan 015 — Site header

Status: draft, to review

Source: `documentation/roadmap.md` (015 Site header) and a request from the product owner: an admin chooses the title of the site, the colour of its header and its images.

## Goal

The public site gets a header that an admin sets up in the administration. Four things can be chosen:

- the **site title**, shown in the header and in the title of every browser tab (it replaces the name written in the code),
- the **colour** of the header, free, with a text colour that is picked automatically so that the title stays readable,
- a **banner image**, shown behind the header,
- a **logo image**, shown next to the title.

Both images are optional and come from the media library. The settings live in one row of a new table, edited in a new admin screen that only an `admin` can open.

## Out of scope

- The navigation menu. Plan 010 puts the menus in the header; this plan only makes the header and leaves room for it.
- A footer, a favicon, the web manifest and the emails. The manifest name (`manifest.webmanifest`) and the emails keep the name written in the code, and a backlog item records it.
- A different header per page or per scope. The settings are global.
- A history of the settings, a draft or a publication date. A saved change is live at once.
- Fonts, other colours of the site, a dark mode.
- Cropping or resizing the images: the media library already stores the variants (320, 800 and 1600 pixels wide).
- Changing the 404 and error pages, which keep their present look.

## Global constraints

Every section below carries these requirements.

- Only an `admin` (global role) can change the settings. The mutation loads the actor again and checks the rule, like the other core mutations; the route only parses the form and calls it. Anyone can read the settings, since the public site shows them.
- The settings are one row. The table has a fixed primary key with a check that forces it, so a second row is impossible, and the migration inserts the default row, so reading never finds nothing and a fresh install works.
- The title is trimmed, with inner spaces collapsed, 1 to 80 characters. The colour is `#rgb` or `#rrggbb` in any case on input and is stored as `#rrggbb` in lower case. A database check refuses anything else.
- The two images are nullable references to `images` with `ON DELETE RESTRICT`, like the SEO image of a page. An image used as a header image must exist and be public (`minRole` is `public`), since visitors are not signed in. The same rule as the SEO image, checked in the mutation.
- The text colour is one pure function in core, `readableTextColor(background)`, with no database and no request, so the header, the live preview in the form and the tests all apply the same rule: it returns white or black, whichever has the higher WCAG contrast ratio with the background.
- Images keep their one address, `/medias/:id/:variant`: the banner uses the `1600` variant and the logo the `320` one.
- The core module never touches `Request` or `Response` and never imports from `apps/*` (see `CLAUDE.md`). The web app maps each error code to a French message.
- All user-facing strings are French, written in the code. Code, identifiers, comments, commit messages and documentation are English.
- Database-backed tests create their client in a `beforeAll` hook, skip without `DATABASE_URL`, and clean up with `cleanUpAfterTests`. The settings row is shared by every test file, so a test that changes it puts the previous values back in a fixture, and no other test depends on the title.
- Each top-level section below is one commit.

## Decisions taken in this plan

- **Two images, not one.** "The header image" is read as two optional images: a banner that covers the header and a logo next to the title. Either, both or none can be set.
- **The colour always shows.** It is the background of the header when there is no banner, the colour seen while the banner loads, and a layer at 70% opacity over the banner, so the text colour computed from it stays readable over any picture. The 70% is checked by eye on real images when the screen is built.
- **Free colour, automatic text.** The form uses a colour picker and a text field for the hexadecimal value, with a live preview of the header. The text colour is computed, never chosen.
- **The logo is decorative.** It sits next to the title, which says the same thing, so its `alt` is empty. The banner is a CSS background.
- **One layout for the public site.** `apps/pwa/app/routes/_public.tsx` becomes the layout route of the public pages (`_public._index` and `_public.$` have none today). Its loader reads the settings and it renders the header above the page. If plan 010 has already created this layout when this plan is implemented, the header is added to it instead.
- **The header does not change the caching.** Public pages carry no cache headers today (see the backlog), so reading the one-row table on each request changes nothing there.
- **The site title replaces `SITE_NAME`.** The constant of `features/pages/seo.ts` goes away: the tab title (`<page> – <site title>`), `og:site_name`, the home placeholder and the 404 title all read the settings.
- **Last write wins.** Only admins edit this, rarely, so there is no version number to compare. The row keeps `updated_at` and `updated_by` for support.
- **The admin screen is `/admin/entete`**, titled « En-tête du site », in the navigation next to the other global settings, shown to admins only.

## 1. Readable text colour rule in core

Commit: `feat: add the readable text colour rule`

- `packages/core/src/site/rules.ts`: `readableTextColor(background: string): '#ffffff' | '#000000'` (WCAG relative luminance and contrast ratio), `normalizeHexColor(input: string): string | null` (`#abc` and `#AABBCC` give `#aabbcc`, anything else gives `null`) and `DEFAULT_HEADER_COLOR`. It imports nothing from `apps/*` and nothing server-only.
- `packages/core/src/site/rules.test.ts`.

Done when the tests show: white on black, dark blue and dark red; black on white, yellow and light grey; the colours near the switch (mid grey) pick the side with the higher contrast and never the lower; the contrast ratio of the returned colour is at least 4.5 for every colour of a sample of the whole range (checked by looping over the corners and a grid of the colour cube); `#abc`, `#ABC` and `#AABBCC` normalize, while `abc`, `#abcd`, `#12345g`, `rgb(0,0,0)` and the empty string give `null`.

## 2. Database schema

Commit: `feat: add the site settings table`

- `packages/db/src/schema/site.ts`: `site_settings` with `id` (smallint primary key, check `id = 1`), `title` (text, not null, check length 1 to 80), `header_color` (text, not null, check `^#[0-9a-f]{6}$`), `header_image_id` and `header_logo_id` (uuid, nullable, `ON DELETE RESTRICT` references to `images`), `updated_at` and `updated_by` (references `user`, `ON DELETE SET NULL`). Exported from `schema/index.ts`.
- Migration generated with `make db-generate`, then completed by hand with the insert of the default row (`HoopersClub`, `DEFAULT_HEADER_COLOR`) so the table is never empty. The values are written in the migration and do not import code, since a migration must not change when the code does.
- `packages/db/src/schema/site.test.ts`.
- `documentation/database-diagram.mermaid` updated and shown to the user for review (guideline).

Done when the tests show: the migration leaves exactly one row with the default values (run on a scratch schema, like the migration test of plan 014); a second row is refused; an empty or 81-character title, and the colours `red`, `#fff`, `#AABBCC` and `#12345g`, are refused by the checks; an image of the library cannot be deleted while the row points to it (banner and logo), and deleting the user that saved the row keeps the row.

## 3. Site settings module in core

Commit: `feat: add the site settings module to the core`

- `packages/core/src/site/schemas.ts`: the title (trim, collapse spaces, 1 to 80, French messages), the colour (`normalizeHexColor`, refused otherwise) and the two image ids (a UUID or `null`), with `siteSettingsInputSchema`.
- `packages/core/src/site/errors.ts`: `SiteError` with the codes `forbidden`, `invalid_input` and `header_image_not_public` (the image does not exist or is not public).
- `packages/core/src/site/queries.server.ts`: `getSiteSettings(db)` returns the title, the colour, the text colour computed by the rule, and the two images (id and library alt text) or `null`.
- `packages/core/src/site/mutations.server.ts`: `updateSiteSettings(db, actorId, input)` loads the actor, requires a global `admin`, parses the input, checks the images, and updates the row with `updated_at` and `updated_by`. It returns the saved settings.
- Tests: `schemas.test.ts` and `site.server.test.ts` (database).

Done when the tests show: an admin saves the four values and reads them back; the text colour follows the colour; a manager, an editor, a member, a viewer and a scoped admin are refused with `forbidden` and nothing changes; a title that is empty, too long or only spaces, and a bad colour, are refused with `invalid_input` and nothing changes; a restricted image, an image that does not exist and a value that is not a UUID are refused for each of the two fields; `null` removes an image; the same image can be the banner and the logo; saving twice keeps one row; the two calls run together end with one of the two sets of values, never a mix.

## 4. Protect the header images in the media library

Commit: `feat: keep the header images from being restricted or deleted`

- `packages/core/src/media/usage.server.ts`: `siteImageUsage(db, imageIds)` reads `site_settings` (the table is the contract, as for the SEO image) and tells, for each image, whether it is the banner, the logo or both.
- `packages/core/src/media/mutations.server.ts`: restricting an image used by the header is refused with a new `used_by_site` code, like `used_by_page`, and deleting it gives `in_use` with the site as one of the users. `errors.ts` and the French messages of the media screen (`apps/pwa/app/features/media/media-errors.ts`) say where it is used (« utilisée dans l’en-tête du site »).
- `documentation/media-routes.md` says the header images are also protected.
- Tests added to `media.server.test.ts` and `media-errors.test.ts`.

Done when the tests show: an image used as banner, as logo or as both cannot be made restricted and cannot be deleted, and the message says where it is used; once the header no longer uses it, it can be restricted and deleted; the other images of the library are not affected.

## 5. Admin screen

Commit: `feat: add the site header screen to the administration`

- `apps/pwa/app/routes/admin.entete.tsx`: a thin loader (admin only, like `/admin/perimetres`) that reads the settings and the public images of the library, and a thin action that calls `updateSiteSettings` and maps `SiteError` to a French message.
- `apps/pwa/app/features/site/site-header-screen.tsx`: the form with the title, the colour (picker and hexadecimal field kept in step), the banner and the logo (the image picker of the gallery editor, fed with public images only, each with a « Aucune image » choice) and a live preview of the header built from the same component as the public site, with the text colour from `readableTextColor`. The saved message is a status; a failure is an alert next to the form.
- `apps/pwa/app/features/site/site-errors.ts`: the French message of each code.
- The navigation (`features/admin/navigation.ts`): « En-tête du site », admin only, with its description.
- Tests: screen, errors, route and navigation tests.

Done when the tests show: the form starts with the saved values; changing the colour updates the preview and its text colour at once, and a hexadecimal value typed by hand updates the picker; an invalid hexadecimal value shows a message and is not sent; only public images are offered, and « Aucune image » removes one; saving sends the four values; a refusal shows its French message and keeps what was typed; a non-admin gets the 403 page and does not see the navigation item.

## 6. Public header

Commit: `feat: show the site header on the public pages`

- `apps/pwa/app/routes/_public.tsx`: the layout route, with a loader that reads the settings (headers of the page routes are unchanged) and an `<Outlet />` under the header.
- `apps/pwa/app/features/site/site-header.tsx`: the header component, shared with the preview of section 5: the colour as background, the banner as a CSS background with the colour layer over it, the logo with an empty `alt`, the title as a link to `/`, and the text colour from the settings. It leaves a slot for the menu of plan 010.
- `apps/pwa/app/features/pages/seo.ts`: `SITE_NAME` is removed; `pageMeta` takes the site title. The routes `_public._index.tsx` and `_public.$.tsx` read it from the layout data for the tab title, `og:site_name`, the home placeholder and the 404 title.
- Tests: header component, layout route and `seo.test.ts`.

Done when the tests show: the title, the colour and the text colour are rendered; the banner and the logo appear only when set, with the right variants (`/medias/:id/1600` and `/medias/:id/320`); the logo has an empty `alt`; the title links to the home page; the tab title is `<page> – <site title>` and `og:site_name` is the site title; the home placeholder shows the site title; the admin and the sign-in pages do not get the header.

## 7. End-to-end tests

Commit: `test: cover the site header end to end`

- `apps/pwa/e2e/site-header.spec.ts`: an admin sets a title, a dark colour and a public image as banner and logo; a visitor sees them on the home page and on a page. The title is in the tab title, the computed background is the chosen colour, the text is white; a light colour turns the text to black. A restricted image is not offered; an image used by the header cannot be restricted or deleted from the library, and the message names the header. A manager is refused. The settings are put back in a fixture, so the other specs see the default title.
- `apps/pwa/e2e/support/fixtures.ts`: the fixture that saves and restores the settings row, and the cleanup of the images this spec creates.

Done when the spec passes on the production build, and the whole e2e suite passes with it.

## 8. Documentation, roadmap and backlog

Commit: `docs: document the site header`

- `documentation/site.md`: the data model, who can change it, the rules for the images, the text colour rule and what the public site shows (the reference, like `pages.md`). `documentation/kickoff.md` gets a short "Site settings" part in the access section (admin manages settings) and a link to it.
- `documentation/roadmap.md`: 015 marked implemented, with the schema line filled in. The plan index: status `Done`.
- `documentation/backlog.md`: one item, « The site title is not used by the web manifest and the emails », Low, with `apps/pwa/public/manifest.webmanifest`, `app/emails/*` and `app/lib/mail.server.ts`, source this plan.
- The README only if it lists the admin screens (it does: add the new one).

Done when the roadmap, the index, the kickoff and the README agree with the code, and the backlog has the new item and no item that this plan resolved (none is expected).

## Points to confirm

1. **Two images.** The banner and the logo are two settings. If one image is wanted, say which role it has and sections 2, 3, 5 and 6 get simpler.
2. **Name and place of the screen.** `/admin/entete`, « En-tête du site », admin only.
3. **Default colour.** `#18181b`, a near-black that matches the current neutral theme, with white text. The default title is `HoopersClub`.
4. **Title length.** 80 characters.
5. **Error pages.** The 404 and error pages keep their present look, without the header.
6. **Order with plan 010.** The roadmap puts Menus first. Whichever plan lands first creates `_public.tsx`; the other adds to it.

## Changes made while implementing

- The banner is an `<img>` behind the header (with `alt=""`), not a CSS background, so that the browser can pick the cached `1600` variant and the preview and the public site draw the same markup.
- `/admin/entete` is open to a global admin only: a scoped admin gets a 403 when the page loads, instead of a form that the module would refuse to save.
- Tests that change the shared settings row take a lock (`test-site-settings-lock.ts`), and the schema tests of `packages/db` run on a scratch copy of the table, because test files run in parallel on one database.
- `FALLBACK_SITE_TITLE` (`HoopersClub`) stays in `features/pages/seo.ts` for the tags of the error pages, where the layout has not loaded.
- The roadmap entry is not updated by this branch: the 015 row and section come with the roadmap pull request (`roadmap-updates`), and are marked implemented once it is merged.
