# Plan 006 — Media library

Status: draft, waiting for review (points to confirm answered)

Source: `documentation/kickoff.md` (Media module, Access module: Viewing and Rights by role, Media storage) and `documentation/roadmap.md` (plan 006). It builds on plan 003 (access rules, admin shell) and plan 005 (the `viewer` role).

## Goal

A library of images that editors upload, describe and restrict. At the end, `editor` and above upload JPG, PNG and WebP images (10 MB maximum) from `/admin/medias`. Each image has an alternative text, a minimum role and an optional scope. The app re-encodes it, generates three WebP variants and stores it in an S3 bucket: public images in the public bucket (served through the CDN), restricted images in the private bucket (served through the app, which checks the viewer's rank and redirects to a short-lived presigned URL). The image routes are documented in `documentation/media-routes.md`.

## Out of scope

- The image picker, the image gallery block and the rule "a block only uses images whose `minRole` is at or below its own" (plan 007, Layouts), and the admin warning about a public image used only in restricted blocks.
- `seoImage` and the rule "`seoImage` must be a public image" (plan 008, Pages, and plan 009, Posts).
- Knowing where an image is used. Until Layouts and Pages exist, nothing uses an image, so deleting is not blocked.
- Quotas, replacing the file of an existing image (upload a new one instead), cropping, animated images, SVG, and the cleanup of orphaned objects in the buckets.
- The worker. Everything runs in the web app (see "Approaches").
- Deployment: the Scaleway buckets and CDN belong to plan 011. This plan only needs an S3-compatible endpoint.

## Approaches

The upload could go three ways. The user chose **A**.

- **A. Upload through the app, variants generated synchronously (chosen).** The form posts the file to a route action; `packages/core` checks the real file type, `sharp` re-encodes it and makes the variants, and the files are written to S3. One request, one place to test, and re-encoding removes EXIF metadata (including GPS) before anything is stored. The file passes through the server, which is fine at 10 MB with a handful of editors. It departs from the kickoff's "signed uploads" for the upload itself; presigned URLs are used to read restricted images.
- **B. Direct-to-S3 presigned upload, variants by the worker.** Keeps files off the server but adds a confirm step, a "variants pending" state, a pg-boss job, orphan handling and a quarantine for unverified files. About twice the work, and it only pays off with frequent or large uploads.
- **C. Upload through the app, variants by the worker.** Adds B's pending state without B's benefit at this size.

Moving to B later does not change the data model: `packages/core` stays the only code that calls S3 and `sharp`.

## Global constraints

Every section below carries these requirements.

- Accepted formats: JPEG, PNG and WebP, detected from the file's bytes, never from its name or declared type. Maximum size: 10 MB (`10 * 1024 * 1024` bytes).
- Variants: `320`, `800` and `1600` pixels wide, WebP, never enlarged; plus `original`, the re-encoded upload in its own format.
- Presigned URLs for restricted images last 60 seconds.
- `minRole` defaults to `viewer`; `scope` defaults to none. An image is public when `minRole` is `public`.
- Alternative text is required (1 to 300 characters once trimmed).
- Only `editor` and above reach the library. Uploading, editing and deleting are rule functions in `packages/core`, which the mutations enforce; screens only offer what the rules allow.
- All user-facing strings are French, written in the code. Code, identifiers, comments, commit messages and documentation are English. Dates use `DD/MM/YYYY`.
- Routes and mutations stay thin and never import across the boundaries described in `CLAUDE.md`: `packages/core` never touches `Request` or `Response` and never imports from `apps/*`.
- Exact versions of any new dependency (`sharp`, the AWS SDK clients, the S3-compatible image) are checked against current documentation at implementation time.
- Database-backed tests create their client in a `beforeAll` hook and skip without `DATABASE_URL`. Tests that need S3 skip without `S3_ENDPOINT`.
- Each top-level section below is one commit.

## Decisions taken in this plan

The kickoff leaves these open. Each is listed again under "Points to confirm".

- **Table and names.** The table is `images` (the roadmap's name). Routes use French paths like the rest of the admin: `/admin/medias` for the library and `/medias/:id/:variant` for serving.
- **Who may do what.** Rules are pure functions in `packages/core/src/media/rules.ts`, using the effective role on the image's scope (a global assignment counts everywhere; with no scope only global assignments count).
  - Upload: `editor` or above on the chosen scope. A scoped editor must pick one of their scopes; "no scope" needs a global `editor`. Same rule as posts.
  - Edit the alternative text: `editor` or above on the image's scope.
  - Delete: `manager` or above on the image's scope, or the `editor` who uploaded it.
  - Change `minRole` or scope after upload: `manager` or above on the current scope, and, when the scope changes, on the new scope too. At upload the uploader chooses both freely within the first rule.
  - View in the library and be served the file: `canView(effectiveRole(actor, image.scope), image.minRole)`, the same evaluation as content. A visitor is `public`.
- **Where the files live.** Keys are `images/<id>/original.<jpg|png|webp>` and `images/<id>/<320|800|1600>.webp`. The file name the editor uploaded is kept for display only (cut to 200 characters) and never appears in a key. The bucket is derived from `minRole`, not stored. The image bytes never change once uploaded, so public objects are cached as immutable.
- **Changing visibility moves the files.** The row is locked first. Public to restricted: copy to the private bucket, delete from the public bucket, then update the row; if the delete fails, the row stays public and the operation fails, so a restricted image is never left readable in public by accident. Restricted to public: copy to the public bucket, update the row, then delete from the private bucket (a failure there is logged and harmless).
- **One file per request.** The UI accepts several files but posts them one at a time, so the 10 MB limit is checked on `Content-Length` before the body is parsed, and again on the bytes.
- **Animated images are refused**, like any file that is not a single still image.
- **Pixel cap.** Images above 40 megapixels are refused before decoding fully, so a small file cannot expand into gigabytes of memory.
- **Serving.** `GET /medias/:id/:variant` always works, whatever the visibility, so a link survives a change of visibility. Public image: 302 to the CDN URL. Restricted image the viewer may see: 302 to a presigned URL with `Cache-Control: private, no-store`. Unknown id or unknown variant: 404. Restricted image the viewer may not see: 401 for a visitor, 403 for a signed-in user whose rank is too low. These are plain status codes with no redirect (an image is a sub-resource, so a login redirect would be useless in an `<img>`), and no `WWW-Authenticate` header, since sessions use cookies. The id is a random UUID, so answering 401 or 403 instead of 404 only tells someone who already holds the id that the image exists.
- **Scope deletion.** A scope used by images cannot be deleted. The scope blockers gain an `images` count, and the scopes screen lists it.
- **Local S3.** A single S3-compatible container with two buckets, created by a one-shot init container so `make setup` stays thin. The image is chosen and pinned at implementation time (it must support presigned URLs, anonymous read on one bucket and path-style addressing).

## 1. Database schema

Commit: `feat: add the images schema and migration`

- `packages/db/src/schema/access.ts`: a new enum `min_role` with every value of `ROLES` (`admin`, `manager`, `editor`, `member`, `viewer`, `public`), exported for later content tables. The existing `role` enum (assignable roles) is unchanged.
- `packages/db/src/schema/media.ts`, exported from `schema/index.ts`: `images` with `id` (uuid), `filename`, `alt_text`, `mime_type` (`image/jpeg`, `image/png` or `image/webp`, checked), `size_bytes` and `width` and `height` (integers, positive, of the stored original), `min_role` (default `viewer`), `scope_id` (references `scopes`, restrict, nullable), `created_by` (references `user`, set null), `created_at`. Indexes on `scope_id` and on `created_at`.
- Migration `0004_images` generated with `make db-generate`.
- `documentation/database-diagram.mermaid` updated and shown to the user for review (guideline).

Done when: `make db-reset` applies the migration, and a test shows that an unsupported `mime_type`, a zero `width` and a deleted scope that still has images are rejected.

## 2. Local object storage

Commit: `chore: add local object storage`

- `docker-compose.yml`: an S3-compatible service on `${S3_PORT:-9004}` and a one-shot init service that creates `hoopers-public` (anonymous read) and `hoopers-private`. `make services-up` waits for both.
- `.env.example`: `S3_PORT`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BUCKET`, `S3_PRIVATE_BUCKET`, `S3_PUBLIC_BASE_URL` (the CDN in production, the public bucket URL locally), `S3_FORCE_PATH_STYLE`. Local values only.
- `.github/workflows/ci.yml`: the same service and variables next to Postgres and Mailpit, so the S3-backed tests and the end-to-end tests run in CI.
- `Makefile`: update the `services-up` and `services-down` descriptions (they start more than Postgres and Mailpit). `README.md`: the ports table, the Makefile table and a short "Object storage" note.

Done when: `make services-up` starts the service, and an anonymous request for an object in the public bucket works while the same request on the private bucket is refused.

## 3. Storage in core

Commit: `feat: add the image storage to core`

Files: `packages/core/src/media/storage.server.ts` (the port), `s3-storage.server.ts` (the S3 adapter), `memory-storage.server.ts` (a fake for tests), and their tests.

Interfaces produced:

- `type Bucket = 'public' | 'private'`.
- `interface ImageStorage { put(bucket: Bucket, key: string, body: Buffer, contentType: string): Promise<void>; copy(from: Bucket, to: Bucket, key: string): Promise<void>; remove(bucket: Bucket, keys: readonly string[]): Promise<void>; presignedUrl(key: string, expiresInSeconds: number): Promise<string>; publicUrl(key: string): string }`. `presignedUrl` only ever signs the private bucket.
- `createS3Storage(config: S3Config): ImageStorage`, where `S3Config` holds the endpoint, region, credentials, the two bucket names, the public base URL and the path-style flag. It is built by the caller from its environment, so `core` reads no environment variable.
- `createMemoryStorage(): ImageStorage & { objects: Map<string, { bucket: Bucket; contentType: string; body: Buffer }> }`.
- Objects in the public bucket are written with `Cache-Control: public, max-age=31536000, immutable`.

Tests: the same contract suite runs against the memory fake always and against the S3 adapter when `S3_ENDPOINT` is set. It asserts that `put` then `copy` then `remove` leaves the right objects in each bucket, that `publicUrl` is `<base>/<key>`, and that a presigned URL fetches the object and stops working after it expires (use a 1 second lifetime).

Done when: both suites pass.

## 4. Image processing

Commit: `feat: add image validation and variants`

File: `packages/core/src/media/process.server.ts` with its test, and `constants.ts` for the limits.

Interfaces produced:

- `constants.ts`: `MAX_UPLOAD_BYTES`, `MAX_PIXELS` (40 000 000), `VARIANT_WIDTHS = [320, 800, 1600] as const`, `type Variant = 'original' | '320' | '800' | '1600'` (the form used in routes and keys), and `ALLOWED_TYPES`.
- `processImage(bytes: Buffer): Promise<ProcessedImage>` where `ProcessedImage = { mimeType: AllowedType; width: number; height: number; original: Buffer; variants: { width: number; body: Buffer }[] }`. It throws `MediaError` (see section 6) with the codes `empty`, `too_large`, `unsupported_format`, `unreadable_image`, `too_many_pixels`.
- `variantKey(id: string, variant: Variant, mimeType: AllowedType): string` and `storedContentType(variant, mimeType): string`.

Behaviour: the format comes from the decoded bytes. The image is rotated upright from its EXIF orientation, then re-encoded in its own format with no metadata. Variants are WebP, never wider than the original.

Tests (names and what they assert):

- `rejects a text file named photo.jpg` (code `unsupported_format`), `rejects an SVG`, `rejects a PDF`.
- `rejects an empty buffer` (`empty`) and `rejects a corrupt JPEG` (`unreadable_image`).
- `rejects more than 10 MB` (`too_large`) without decoding it.
- `rejects an image above 40 megapixels` using a tiny, highly compressible PNG, and the test checks it returns quickly.
- `rejects an animated WebP`.
- `removes EXIF metadata and keeps the image upright`: a fixture JPEG with GPS tags and orientation 6; the output has no EXIF and its width and height are swapped.
- `does not enlarge`: for a 500 px wide image, the `320` variant is 320 px wide and the `800` and `1600` variants are 500 px wide, never more.
- `keeps the format of the original`: JPEG stays JPEG, PNG stays PNG, WebP stays WebP.

Done when: the tests pass using small fixtures generated by `sharp` inside the tests (no large binary files in the repository, except one tiny JPEG with EXIF).

## 5. Media rules

Commit: `feat: add the media rules to core`

File: `packages/core/src/media/rules.ts` with `rules.test.ts`. Pure functions, no database, built on `effectiveRole`, `atLeast` and `canView` from `access`.

Interfaces produced (the first argument is the `Actor`, or `null` for a visitor where noted; `Decision` and the denial reasons are those of the access module, extended with `'not_uploader'` if needed):

- `canUploadImage(actor: Actor, scopeId: string | null): Decision`
- `canViewImage(actor: Actor | null, image: { minRole: Role; scopeId: string | null }): boolean`
- `canEditImage(actor: Actor, image: ImageSubject): Decision` (alternative text)
- `canDeleteImage(actor: Actor, image: ImageSubject): Decision`
- `canChangeImageVisibility(actor: Actor, image: ImageSubject, next: { minRole: Role; scopeId: string | null }): Decision`
- `uploadableScopes(actor: Actor, scopes: readonly { id: string }[]): { global: boolean; scopeIds: string[] }`, used by the form to offer only allowed choices.
- `ImageSubject = { minRole: Role; scopeId: string | null; createdBy: string | null }`.

Tests: a table-driven suite with one row per rule and role. At least: a global `editor` uploads with no scope; a scoped `editor` is refused with no scope and on another scope; an `editor` deletes their own image but not another editor's; a scoped `manager` deletes in their scope only; a `manager` cannot move an image into a scope they do not hold; a `member` and a `viewer` cannot upload; a visitor sees only `public` images; an image on scope S with `minRole` `editor` is visible to an `editor` on S and not to an `editor` on another scope.

Done when: the suite passes.

## 6. Queries and mutations

Commit: `feat: add the media queries and mutations to core`

Files: `packages/core/src/media/queries.server.ts`, `mutations.server.ts`, `schemas.ts` (Zod, shared with the form), `errors.ts`, `types.ts`, `urls.ts`; and a change to the access module for scope blockers.

Interfaces produced (executor and storage are arguments, like the access module):

- `type Image = { id: string; filename: string; altText: string; mimeType: AllowedType; sizeBytes: number; width: number; height: number; minRole: Role; scopeId: string | null; createdBy: string | null; createdAt: Date }`.
- `listImages(db, actor: Actor, options?: { q?: string; page?: number }): Promise<ImagesPage>` — 24 per page, newest first, `q` matches the file name and the alternative text (partial, case-insensitive). Only images the actor may view are returned, and the filtering is done in SQL so the total and the pages are right.
- `getImage(db, id: string): Promise<Image | null>` — no access check; the caller applies `canViewImage`.
- `uploadImage(db, storage, actor, input: { file: { name: string; bytes: Buffer }; altText: string; minRole: Role; scopeId: string | null }): Promise<Image>`. Order: check the rule, `processImage`, write every object, insert the row. If the insert fails, the objects are removed.
- `updateImage(db, storage, actor, id, patch: { altText?: string; minRole?: Role; scopeId?: string | null }): Promise<Image>` — moves the files as described under "Decisions".
- `deleteImage(db, storage, actor, id): Promise<void>` — deletes the row, then the objects (a failure is logged, not thrown).
- `class MediaError extends Error` with a stable `code`: the codes of section 4 plus `alt_required`, `not_found`, `forbidden` (with the access `DenialReason`) and `storage_failed`.
- `urls.ts`: `imagePath(id: string, variant: Variant): string` returns `/medias/<id>/<variant>`; `imageUrl(storage, image, variant): string` returns the CDN URL for a public image and `imagePath` otherwise. Later blocks use `imageUrl`.
- Access module: `ScopeBlockers` gains `images: number`, `deleteScope` counts them, and the scopes screen lists them. The existing refusal test gets an images case.

Tests (database-backed, with the memory storage):

- upload stores the original and the three variants in the right bucket and returns the row; a restricted upload goes to the private bucket.
- upload refused for a `viewer`, for a scoped editor with no scope, for a blank alternative text; nothing is stored or inserted in each case.
- upload removes the stored objects when the insert fails (force it with a storage double that throws on the last `put`).
- `listImages` returns a restricted image to an editor on its scope and hides it from an editor on another scope, with correct `total`; search and pages work.
- `updateImage` public to restricted moves the objects; when the public delete fails the row is unchanged and the call fails; restricted to public moves them back; two concurrent changes end in a consistent state.
- `deleteImage` removes the row and every object; an editor cannot delete another editor's image.
- `deleteScope` is refused with `images: 1` when an image uses the scope.

Done when: the suite passes against a local database.

## 7. App wiring and the image route

Commit: `feat: serve images through the app`

- `apps/pwa/app/lib/env.server.ts`: validate the `S3_*` variables (all required except the endpoint-related flags with defaults); update `env.server.test.ts` (missing variable named, no value leaked).
- `apps/pwa/app/lib/storage.server.ts`: builds the `ImageStorage` once from the environment, the way `db.server.ts` builds the database.
- `apps/pwa/app/routes/medias.$id.$variant.tsx`: a resource route with a loader only.
  - Parses the id (UUID) and the variant (`original`, `320`, `800`, `1600`); anything else is a 404.
  - Loads the image, evaluates `canViewImage(access?.actor ?? null, image)` with `getAccess` (a visitor is allowed to try).
  - Public image: 302 to `storage.publicUrl(key)` with `Cache-Control: public, max-age=300`.
  - Restricted and allowed: 302 to `storage.presignedUrl(key, 60)` with `Cache-Control: private, no-store`.
  - Restricted and not allowed: 401 for a visitor, 403 for a signed-in user, both with `Cache-Control: no-store` and an empty body. Not found: 404 with `Cache-Control: no-store`.
- `apps/pwa/test/routes/medias.test.ts`: the route's loader with the memory storage and a test database.

Tests: public image redirects to its CDN URL; restricted image redirects to a presigned URL for an editor on its scope; the same restricted image gives 401 to a visitor, and 403 to a `viewer` and to an editor on another scope; an unknown id, an invalid UUID and an unknown variant give 404; every refusal has an empty body and `Cache-Control: no-store`; the `Cache-Control` values above.

Done when: the loader tests pass and `curl -i localhost:5173/medias/<id>/800` behaves as documented for a public and a restricted image.

## 8. Admin library screen

Commit: `feat: add the media library to the administration`

- `apps/pwa/app/features/admin/navigation.ts`: a `media` item, "Médias", at `/admin/medias`, for every actor who can enter the administration; update `navigation.test.ts` and the dashboard test.
- `apps/pwa/app/routes/admin.medias.tsx`: loader (`requireRole(request, 'editor')`, `listImages` with `?q=` and `?page=`, the uploadable scopes) and an action with the intents `upload`, `update` and `delete`. The upload action rejects when `Content-Length` is above the limit plus a small margin (413, French message), then parses one file with the framework's multipart file parser (limit set to `MAX_UPLOAD_BYTES`; check the parser's API in the React Router docs for the installed version).
- `apps/pwa/app/features/media/`: `media-screen.tsx` (a grid of the `320` variant with alternative text, the visibility badge and the date; search; pagination), an upload dialog (several files chosen, sent one by one with a fetcher each, with a per-file status and error), an edit dialog (alternative text, "Visible par", "Périmètre"; only the fields the rules allow), a delete confirmation, and `media-errors.ts` mapping each `MediaError` code to a French sentence. Use the existing shadcn components; add any missing one with the shadcn CLI.
- French strings to use: "Médias", "Téléverser des images", "Texte alternatif", "Visible par", "Périmètre", "Aucun périmètre", "Supprimer l'image", "Le fichier dépasse 10 Mo.", "Format non pris en charge : utilisez une image JPG, PNG ou WebP.".

Tests: component tests for the screen (empty state, grid, the edit dialog hides the visibility fields for an `editor` on an image they may not re-scope, the upload dialog lists a refused file with its message); route tests for the three intents (success, refused by a rule, a 413 on a large `Content-Length`).

Done when: signing in as the seeded admin, you can upload a PNG, see it in the grid, restrict it, and delete it.

## 9. End-to-end tests

Commit: `test: add the media library end-to-end tests`

File: `apps/pwa/e2e/media.spec.ts`, using the existing fixtures (`makeAccount`, `makeScope`) and a small PNG generated in the test.

- An `editor` uploads an image with an alternative text and sees it in the library.
- A global `manager` makes it restricted to `editor`; the image is served to the editor (follow the redirect, status 200, an image content type) and a request without a session gets 401 on `/medias/<id>/800`.
- An `editor` on scope A cannot see or fetch an image on scope B.
- A text file renamed `photo.jpg` is refused with the French message and nothing appears in the library.
- Cleanup: the fixtures delete the images (rows and objects) created by the test, whatever created them.

Done when: `make test-e2e` passes locally and in CI.

## 10. Documentation

Commit: `docs: document the media routes`

- `documentation/media-routes.md`: the reference for everything that serves or manages images.
  - `GET /medias/:id/:variant`: parameters (`id` UUID; `variant` one of `original`, `320`, `800`, `1600`), a table of every response (302 to CDN, 302 to presigned URL, 401, 403, 404) with its headers and cache rules, when it answers 401, 403 and 404, the 60 second presigned lifetime, and a `curl -i` example for each case.
  - `/admin/medias`: the loader parameters (`q`, `page`) and the three action intents with their form fields, the 10 MB limit and the one-file-per-request convention, and the error codes with their HTTP status.
  - Storage layout: buckets, key format, content types and caching, what changes when visibility changes.
  - For other modules: how to display an image with `imageUrl`, which variant to pick, and the rule that `seoImage` and blocks must check `minRole` themselves (plans 007 to 009).
- `documentation/kickoff.md`: in the Media module section, add the variants, the routes and a link to `media-routes.md`; keep the existing rules.
- `README.md`: add the library and the object storage to the features and setup sections, and a link to `media-routes.md`.
- `documentation/plans/index.md`: add the line `006 | Media library | Draft`, changed to `Done` when the work is merged. `documentation/roadmap.md`: mark 006 done at the same time.

Done when: every example in `media-routes.md` was run against `make dev` and gives the documented answer.

## Review focus

The inputs this feature will meet that the spec does not mention, most likely first. Each has a test in the section named.

- A file named `photo.jpg` that is really an SVG, HTML or PDF is refused and nothing is stored (sections 4 and 9).
- A small file that decodes to a huge image is refused before it uses the server's memory (section 4).
- A phone photo with GPS metadata and a rotated orientation is stored without metadata and upright (section 4).
- A visibility change that fails halfway never leaves a restricted image readable in the public bucket (section 6).
- A refusal never leaks the image: 401 or 403 with an empty body and `no-store`, and no redirect or presigned URL (section 7).

## Points to confirm

Answered by the user on 05/12/2026:

- **Editors choose visibility at upload: yes.** An `editor` can upload an image as `public`.
- **Refused images: 401 for a visitor and 403 for a signed-in user** whose rank is too low, with 404 only for an unknown id or variant (instead of the 404 first proposed).
- **Deleting an `editor`'s own images: yes**, mirroring "an editor deletes their own drafts".

Still mine to settle:

- **Local S3 image**: chosen and pinned at implementation time against the stated requirements.
- **Three variant widths (320, 800, 1600)** and the 40 megapixel cap are my proposals.
- **Branching.** The branch is `feat/006-media-library`, cut from `main`. Plan 005 (the `viewer` role) must be merged into `main` first, because this plan relies on it; otherwise the branch has to be cut from `rename-user-role`.
