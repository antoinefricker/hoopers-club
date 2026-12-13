# Plan 021 — Redirects administration

Status: done

Source: the request for an administration section, reserved to admins, that lists the redirects stored by the pages module, creates them, edits them and deletes them. Today they are only visible in the database.

## Goal

An admin opens **Contenus › Redirections** (`/admin/redirections`) and can:

- **list** every redirect: old address, target page (title and current path), creation date, with search and pagination,
- **create** a redirect by hand: an old address and a target page,
- **edit** a redirect: change its old address and/or the page it points to,
- **delete** a redirect, after a confirmation.

No schema change: the `redirects` table (`from_path` unique, `page_id`, `created_at`) already holds what is needed, so `database-diagram.mermaid` does not change.

## Out of scope

- Redirects to a URL or a built-in route: a redirect points to a page, as in `documentation/pages.md`.
- The query string dropped by the public redirect (backlog, `public-page.server.ts`): the public side does not change.
- Access for `manager` or `editor`: the rule is admin only.

## Backlog items it touches

Read in `documentation/backlog.md` before starting:

- _A page that was published and set back to draft leaves no redirect when it is renamed_ (Pages): not resolved here (the rename still records nothing), but an admin can now add the missing redirect by hand with the create function. Keep the item, and mention this workaround in it.
- _The redirect from an old page address drops the query string_ (Pages): untouched.

Nothing is deleted from the backlog by this plan.

## Global constraints

- The screens follow the UI rules of `CLAUDE.md`: shared `SearchInput` and `Pagination` (page size set in core, 20 by default), actions column `w-px` with an `sr-only` "Actions" header, `useActionToast` for action results, an inline `Alert` for an error inside a dialog.
- User-facing text is French, dates are `DD/MM/YYYY` (`fr-FR`). Code, comments, commits and docs are English.
- Loaders and actions stay thin. The rules live in `packages/core`, which never touches `Request` or `Response`.
- Each top-level section below is one commit. The plan file is committed first as `docs: add plan 021 — Redirects administration`, on the branch `redirections-handling` (already cut from a fresh `main`).

## Decisions taken in this plan

- **A new core module `packages/core/src/redirects/`** (`rules.ts`, `schemas.ts`, `errors.ts`, `queries.server.ts`, `mutations.server.ts`), not more code in `pages`. The pages module keeps creating redirects while renaming; this module only administers them. It imports the path rules from `pages` rather than copying them.
- **Admin only, checked twice**: `canManageRedirects(actor)` in `rules.ts` (global `admin` role, like `canManageScopes`), used by the nav permissions, the route loader (`requireRole(request, 'admin')`) and every mutation.
- **What can be created and edited**: `fromPath` and `pageId`. Creation and update share the same validation:
  - `fromPath` is trimmed, loses a leading `/`, and each segment follows the slug rules of pages (`validateSlug`, so lowercase letters, digits, single hyphens). It cannot be empty (the home page has no old path), nor longer than the depth limit of pages.
  - `fromPath` cannot be the current path of a page (`path_taken`): the page wins, as in `pages.md`, and a redirect that shadows a page would never be followed.
  - `fromPath` cannot already belong to another redirect (`from_path_taken`); the unique index is the safety net and its violation is mapped to the same error.
  - `pageId` must be an existing page that is not a draft (`invalid_target`). The target is a page, never a path, so no chain or loop can exist. A redirect whose `fromPath` equals the target's own path is refused by the `path_taken` rule.
- **No optimistic `version`**: the table has none and a redirect is a two-field row. The last save wins, and a redirect deleted meanwhile answers `not_found`.
- **Target picker**: a searchable select of pages fed by a small query (`searchRedirectTargets`, title or path, 20 results), not the whole tree, so it scales. It leaves out draft pages (published and withdrawn pages are listed; a scheduled or expired page keeps its status and is listed). The mutations enforce the same rule: a draft target answers `invalid_target`, since a draft was never public. If a page that already has a redirect is later set back to draft, the list still shows the redirect, and saving it again asks for a new target.
- **List columns**: old address (`/ancien/chemin`), target (title, and the current path in a muted line, with a link to the page editor `/admin/pages/:id`), created on, actions (edit, delete). Search matches the old address, the target title and the target path (case-insensitive). Sorted by creation date, newest first, then id for a stable page.
- **Edit in a dialog.** The page of a dialog is not in the address, so errors are shown inline in the dialog (`Alert`) and the success is a toast, as in the scopes screen. Delete uses an `AlertDialog` that names the old address and says the old link will answer `404`.
- **Route and navigation**: `admin.redirections.tsx`, nav key `redirects`, label « Redirections », section « Contenus », description « Consulter, modifier ou supprimer les anciennes adresses des pages qui renvoient vers leur nouvelle adresse. »

## 1. Domain module `packages/core/src/redirects/`

- `rules.ts`: `canManageRedirects(actor)` and `normalizeRedirectPath(input)` returning the path or a reason (`invalid_path`, `reserved_path`).
- `schemas.ts`: the Zod input of a create and of an update (`fromPath`, `pageId`).
- `errors.ts`: `RedirectError` with codes `not_found`, `forbidden`, `invalid_path`, `path_taken` (a page uses it), `from_path_taken` (another redirect uses it), `invalid_target` (the page does not exist or is a draft), `invalid_input`.
- `queries.server.ts`: `listRedirectsPage(db, { query, page, pageSize })` returning `{ redirects, total, page, pageSize }` (each row: id, `fromPath`, `createdAt`, `page: { id, title, path }`), and `searchRedirectTargets(db, query)`.
- `mutations.server.ts`: `createRedirect(db, actorId, input)`, `updateRedirect(db, actorId, id, input)` and `deleteRedirect(db, actorId, id)`, each checking the actor. Add the export entries in `packages/core/package.json`.
- Tests (`redirects.server.test.ts`, `rules.test.ts`, `schemas.test.ts`): rights, normalization, uniqueness against pages and redirects, search and pagination, create, update, delete, a draft target refused, and that a page rename after an edit still behaves (the redirect it takes over is removed).

## 2. Route and navigation

- `apps/pwa/app/routes/admin.redirections.tsx`: loader (`requireRole 'admin'`, `q` and `page` parsed as in `admin.perimetres.tsx`), action with intents `create`, `update` and `delete`, errors mapped through a new `redirectErrorMessage` (French sentences, in `features/redirects/redirect-errors.ts`, next to the existing `actionErrorMessage` pattern).
- `features/admin/navigation.ts`: `redirects` permission and item, with the matching cases added to `navigation.test.ts` and `admin-layout.test.tsx`. The dashboard leaves it out (`HIDDEN_KEYS`), like the other admin-only configuration sections: it stays in the menu.
- Register the route in the router config if routes are listed explicitly.

## 3. Screen `apps/pwa/app/features/redirects/`

- `redirects-screen.tsx`: table, `SearchInput`, `Pagination` with `hrefFor`, empty state (« Aucune redirection. Elles sont créées quand une page publiée change d'adresse, ou avec « Nouvelle redirection ». »), `useActionToast`.
- `redirect-dialog.tsx`: one form for create and edit, opened by a « Nouvelle redirection » button above the table or by the row's edit button, (old address field, target page picker, with the draft pages left out), inline `Alert` for errors, page picker driven by a fetcher on the same route (`intent=search-targets` through the loader, `?target=` query) so it needs no extra route.
- Delete `AlertDialog`.
- Component tests (React Testing Library, `findToast`): list and empty state, search sends the form, create and edit success and failure (inline), no draft in the picker, delete confirmation, the actions column header is `sr-only`.

## 4. Demo seed and documentation

- Demo seed (plan 016): check whether the seed already carries redirects. If not, no change, since redirects follow from the pages that are imported; say so in the commit.
- `documentation/pages.md`, section "Redirects": describe the administration (who, what can be edited, the rules above) and fix the line « Deleting a page deletes its redirects ».
- `documentation/roadmap.md`: add the entry for plan 021. `documentation/plans/index.md`: add the line, status `Planned`, then `Done` when finished.
- `README.md` is untouched: no Makefile target changes.

## Verification

- `make test` (core tests need the database), `pnpm lint`, prettier on every edited file.
- Run the app with the demo seed: rename a published page, open `/admin/redirections`, create one, edit the old address and check the public old and new links, delete it and check the old link answers `404`, then sign in as a `manager` and check the section is absent from the menu and the route answers `403`.
- In the PR body (only when the user asks for one): total tests passing and how many this plan adds.
