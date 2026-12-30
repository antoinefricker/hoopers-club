# Plan 030 — Several scopes per page, post, play and image

Status: done

Source: `documentation/kickoff.md` (Access module: "a scope is applied to content: … a post carries its scope directly") and plans 003 (Access module), 008 (Pages), 009 (Posts), 006 (Media library) and 023 (Plays), whose single `scope_id` this plan replaces.

## Goal

Let a page, a post, a play (« Système de jeu ») and an image belong to several scopes, for example an article shared by `equipe-jeunes` and `partenaires`. Today each carries at most one `scope_id`, so shared content has to be duplicated or left without a scope.

## Out of scope

- Role assignments and invitations: a `{role, scope}` pair keeps exactly one scope (or none, for a global role).
- The rules of the block types (`layout_block_types`): a rule keeps one optional scope. It applies to a content when the content has that scope among its own.
- Any change to the roles, their ranks or the publication rules.

## Decisions taken in this plan

- **Reading: one scope is enough.** The effective role of a person on a content is the highest role among their global assignments and their assignments on any of the content's scopes. A content with no scope only counts the global ones, as today. It is then compared with « Visible par » (`minRole`) as before.
- **Writing: only the scopes the actor holds.** Creating or changing the scopes of a content needs `manager` or above, as today (an editor on a new post chooses from their own scopes). A scoped actor may add or remove only the scopes they hold as manager; the other scopes of the content stay untouched, and they cannot add or remove them. A global manager may change the whole set. A scoped actor creating a post, a play or an image must give at least one scope they hold, never none; a page follows its parent (see below).
- **Pages: inherit or replace.** `scope_mode` becomes `inherit` or `own`. `inherit` takes the whole set of the parent. `own` uses the page's own list, which replaces the parent's; an empty list is « none ». The effective scopes are still computed by walking the ancestors, so a move or an edit rewrites nothing. Moving a page under another parent keeps the warning when its inherited set would change.
- **Storage: one link table per content.** `page_scopes`, `post_scopes`, `play_scopes` and `image_scopes`, each `(<content>_id, scope_id)` with a primary key on the pair, `<content>_id` cascading on delete and `scope_id` restricted on delete (a scope in use still cannot be deleted; the scopes screen lists what blocks it, now from the link tables). The `scope_id` columns and their indexes are dropped.
- **Data migration.** Each `scope_id` becomes one link row. A page with `scope_mode = 'scope'` becomes `own` with one row, `none` becomes `own` with no row, `inherit` stays. Existing content keeps the same access.
- **Images in a content.** An image can be used in a content (gallery, share image) when it has no scope, or when it shares at least one scope with the content. A content with no scope only accepts images with no scope. It is checked when the content is saved. This also resolves two backlog items (see below).
- **Lists and filters.** The « Périmètre » column shows the names separated by commas, as plain text, with the full list in a tooltip when it is cut. A filter by scope matches a content that has that scope among its own.
- **Form control.** In « Publication et accès », the scope select becomes a multi-select popover (a button showing the chosen names, a list of checkboxes), in the same 3/12 cell. On a page, a first checkbox « Hériter du parent » disables the others. One shared component serves the page, post, play and image forms.

## Backlog

Read `documentation/backlog.md` first. This plan resolves, and deletes in the commit of section 6:

- « A gallery can use an image of another scope » (`layouts/mutations.server.ts`, `layouts/blocks/gallery.ts`).
- « A page's share image is not compared with the page's scope » (`pages/mutations.server.ts`).

Other items are not touched.

## Conventions used throughout

- Domain rules stay in `packages/core` and never touch `Request` or `Response`.
- User-facing strings are French. Code, identifiers, comments, commit messages and documentation are English.
- Each top-level section below is one commit, and `pnpm lint` runs before each.
- Work happens on `feat/multi-scope`, after the commit `docs: add plan 030 — Several scopes per content`.

## 1. Database schema and migration

Commit: `feat: store the scopes of a content in link tables`

- `packages/db/src/schema/{pages,posts,plays,media}.ts`: add the four link tables and their relations, drop `scope_id` and its index. On `pages`, change the enum `page_scope_mode` to `inherit` | `own` and drop the check tying `scope_id` to the mode.
- Generate the migration and edit it by hand to copy every `scope_id` into its link table (and map the page modes) before the columns are dropped.
- Update `documentation/database-diagram.mermaid` and show the diagram to the user.
- Tests in `packages/db`: primary key (no duplicate pair), cascade on content delete, restrict on scope delete, and the copy of existing rows for each content.

Done when: `make db-reset` applies the migration and the `packages/db` tests pass.

## 2. Access rules in core

Commit: `feat: compute the effective role over several scopes`

- `packages/core/src/access/rules.ts`: `effectiveRole` takes a list of scope ids (empty means none); add the helpers that split a requested set into the scopes the actor may change and the ones that stay as they are.
- Each module's `rules.ts` (`pages`, `posts`, `plays`, `media`, plus `site` and `redirects` where they call the access rules): read, create and change checks follow the decisions above. As implemented, these module rules landed with their own sections (3 to 6) rather than here, so the intermediate commits did not typecheck repository-wide until section 7.
- `layouts/rules.ts`: a block type rule with a scope matches when the content has that scope.
- Tests in `access/rules.test.ts` and each `rules.test.ts`: any-scope reading, the scoped actor who cannot touch the other scopes, an empty set, and a global manager.

Done when: the core rule tests pass.

## 3. Pages

Commit: `feat: give a page several scopes`

- `pages/schemas.ts`, `queries.server.ts`, `mutations.server.ts`: the input is `scopeMode` plus `scopeIds`; the queries return `scopes` (id, name, label) and the effective scopes; reading, the tree and the sitemap use the new rule.
- Moving a page keeps the inherited-scope warning, comparing sets.
- Tests in `pages/*.server.test.ts`.

Done when: the pages tests pass.

## 4. Posts

Commit: `feat: give a post several scopes`

- `posts/schemas.ts`, `queries.server.ts`, `mutations.server.ts`: `scopeIds` replaces `scopeId`; the feed, the push targets (`notifySubscribers`) and the reading check use the new rule.
- Tests in `posts/*.server.test.ts`.

Done when: the posts tests pass.

## 5. Plays

Commit: `feat: give a play several scopes`

- `plays/schemas.ts`, `queries.server.ts`, `mutations.server.ts`, `types.ts`: same change as the posts.
- Tests in `plays/*.server.test.ts`.

Done when: the plays tests pass.

## 6. Images and their use in content

Commit: `feat: give an image several scopes and check it against its content` (names the two backlog items above)

- `media/*`: `scopeIds` on upload and edit, signed URLs and the library list use the new rule.
- New shared rule `imageUsableIn(image, contentScopes)` in `packages/core/media/rules.ts`, called when a page, post or layout is saved (gallery block, share image). It refuses with a clear error naming the images.
- Delete the two backlog items.
- Tests in `media/*.test.ts`, `layouts/*.test.ts`, `pages/*.test.ts`.

Done when: the media, layouts and pages tests pass.

## 7. Shared form control and screens

Commit: `feat: choose several scopes in the content forms`

- New `ScopesField` component (`apps/pwa/app/components/scopes-field.tsx`): multi-select popover, with the optional « Hériter du parent » checkbox, built from the shared UI primitives.
- `page-form.tsx` and `post-form.tsx` change together (the two forms stay in line), then `play-form.tsx` and the media form; `form-values.ts` of each feature and the route actions parse repeated `scopeIds` fields.
- Lists (`pages`, `posts`, `plays`, media): comma-separated « Périmètre » column and the scope filter.
- The scopes screen lists what blocks a deletion from the link tables.
- Component tests with `findToast` where relevant; end-to-end tests open « Publication et accès » with `openTab` first.
- The play form is touched: run `make plays-figures` before the pull request and commit the figures.

Done when: `pnpm test`, the end-to-end tests and `pnpm lint` pass.

## 8. Seed and documentation

Commit: `docs: document several scopes per content`

- `packages/seed` (`import.ts`, `export.ts`) and the demo content: read and write the link tables; give one demo article two scopes.
- `documentation/kickoff.md` (Access module), `pages.md`, `posts.md`, `plays.md`, `media-routes.md` and the module references: replace the single-scope wording with the rules above.
- Update `documentation/plans/index.md`.

Done when: `make db-reset` and the seed run, and the docs name no remaining single `scope_id` on these contents.
