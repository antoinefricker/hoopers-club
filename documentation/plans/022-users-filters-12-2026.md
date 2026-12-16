# Plan 022 — Users list filters by role and scope

Status: todo

Source: the request to add filters by role and by scope to the Users screen (`/admin/utilisateurs`), next to the existing search.

## Goal

A manager or an admin opens **Utilisateurs** and can narrow the list with two filters, combined with the search and the pagination:

- **Rôle**: keeps the users who hold this role (`admin`, `manager`, `editor` or `member`),
- **Périmètre**: keeps the users who hold an assignment on this scope, or on no scope (« Global »).

No schema change: `role_assignments` (`user_id`, `role`, `scope_id`) already holds what is needed, so `database-diagram.mermaid` does not change.

## Out of scope

- Filtering on `viewer`: it is implicit for every account and never stored (plan 005), so it would match everybody.
- Filtering the users that hold no assignment at all.
- Changing what a manager sees: the list is still every user, as today.

## Backlog items it touches

Read in `documentation/backlog.md` before starting: no item concerns the users list. Nothing is deleted from the backlog by this plan.

## Global constraints

- The screen follows the UI rules of `CLAUDE.md`: shared `SearchInput` and `Pagination` (page size set in core), `NativeSelect` filters as in `posts-screen.tsx`, labels visible for the filters and the search because they share a row, and the search keeps its `aria-label`.
- User-facing text is French. Code, comments, commits and docs are English.
- The loader stays thin. The filtering lives in `packages/core`, which never touches `Request` or `Response`.
- Each top-level section below is one commit. The plan file is committed first as `docs: add plan 022 — Users list filters`, on the branch `feat/022-users-filters` (cut from `main`).

## Decisions taken in this plan

- **Role and scope match the same assignment.** With role « Éditeur » and scope « Partenaires », a user qualifies only if one assignment is exactly editor on Partenaires, not editor somewhere and member on Partenaires. This is how assignments are read everywhere since plan 020 (role/scope pairs). Each filter alone matches any assignment with that role, or on that scope.
- **Implemented as an `EXISTS` subquery** on `role_assignments`, shared by the count and the page query, so `total` and the pages stay right and a user with several matching assignments is never listed twice.
- **The scope filter has a « Global » choice** (`scope_id IS NULL`), next to the scopes sorted by label. The option value is the scope id, or `global`, as in `assignmentValue`. The role options are `ASSIGNABLE_ROLES` with the labels of `ROLE_LABELS`. The first option of each select is « Tous les rôles » and « Tous les périmètres ».
- **Address**: `?role=editor&perimetre=<scopeId|global>`, next to `q` and `page` (French parameter names as in the posts list: `statut`, `categorie`). Anything invalid (unknown role, unknown scope id) is ignored, so the list is simply not filtered. Changing a filter drops `page`.
- **The filters send the form by themselves** on change, like the posts list does, and the empty state says « Aucun utilisateur ne correspond à ces filtres. » when a filter or a search is set. A « Réinitialiser » link shows when a filter is set.

## 1. Domain query `packages/core/src/access/queries.server.ts`

- `ListUsersOptions` gets `role?: AssignableRole` and `scope?: string | 'global'`.
- `listUsers` adds the `EXISTS` condition to the `where` used for both the count and the page.
- Tests in `access.server.test.ts`: role alone, scope alone, global, role and scope on the same assignment (and not across two assignments), combined with the search, a user with two matching assignments counted once, `total` and pagination with filters.

## 2. Route loader `apps/pwa/app/routes/admin.utilisateurs._index.tsx`

- Parse `role` (kept only if in `ASSIGNABLE_ROLES`) and `perimetre`, pass them to `listUsers`, return them with the scope list for the select.
- Validate `perimetre` against the listed scopes already loaded for the invitation options (no extra query).

## 3. Screen `apps/pwa/app/features/users/users-list.tsx`

- Two `NativeSelect` filters beside the `SearchInput`, with visible labels « Rôle » and « Périmètre ».
- `usersPageUrl` keeps `role` and `perimetre` in the links of the pagination.
- Empty state and « Réinitialiser » as above.
- Tests in `users-list.test.tsx`: the selects show the right options, the current filter is selected, pagination links keep the filters, empty state with a filter, reset link.

## 4. Documentation

- Add the two filters, and their kept-in-the-URL parameters, to the « Users » section of `documentation/kickoff.md`, which describes the list and its search.
