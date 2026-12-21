# Plan 023 — Plays: engine and data

Status: in progress

Source: the request to bring the play editor and the play library of [`antoinefricker/phoopers`](https://github.com/antoinefricker/phoopers) into HoopersClub, without its accounts. This is the first of three plans: 023 is the engine and the data (this plan), 024 the administration (library and editor), 025 the public layout block, the demo seed and the documentation.

## Goal

The domain of the plays exists in `packages/core` and `packages/db`: the animation engine of phoopers, a `plays` table, and the rules, queries and mutations that follow the access model of the posts (scope, « Visible par » audience, status). No screen yet.

## Out of scope

- Screens, routes and the editor (plan 024), the layout block and the seed (plan 025).
- The 3D view, accounts and profiles, the localStorage draft, internationalisation.
- Importing the rows of the phoopers database.

## Backlog items it touches

Read in `documentation/backlog.md` before starting: no open item concerns plays. The gallery scope-comparison item (Layouts) is relevant to plan 025, not to this one. Nothing is deleted from the backlog.

## Global constraints

- Branch `feat/023-plays-data-and-engine`, cut from `main`. The plan file is committed first as `docs: add plan 023 — Plays: engine and data`, then one commit per top-level section.
- Code, comments, commits and docs are English; the messages shown to people are mapped from error codes by the web app (plan 024).
- `packages/core` never touches `Request` or `Response` and never imports from `apps/*`.

## Decisions taken in this plan

- **The engine lives in `packages/core/src/plays/engine/`, without a `.server` suffix.** The server validates the document on save and the browser (plan 024) draws and edits it, both from the same code. It is a copy of `apps/pwa/src/engine` of phoopers, with its eight test files, only reordered by the linter. Its behaviour is not changed.
- **The play is a row with its document in `data` (jsonb).** `title`, `court` and `extent` are columns copied from the document so the library can filter on them; the server rewrites the document's `id` and `name` from the row, so they cannot disagree.
- **A play has no layout, no slug and no publication dates.** It is shown when it is `published` (reusing the `publication_status` enum), which keeps the rules close to the posts without the date logic. `scope_id` null means no scope and `min_role` is never null, like a post.
- **A play with issues can be saved as a draft but not published.** The document is only checked for its shape on save (`parsePlayDocument`); the engine's `validatePlay` reports the rest as issues, which the editor shows. Publishing needs none (`document_has_issues`).
- **Rights follow the posts**: `editor` on the scope to create and edit, `manager` to publish, move, restrict above one's own role and delete, and an editor deletes their own drafts. `viewerReach` and `rolesAtOrBelow` of the posts rules are reused, not copied.
- **Optimistic locking** with `version`, like pages and posts, and a row lock during the update.
- **Duplicating** creates a draft copy « (copie) » with the same scope and audience, a new id and the person as author.
- **Phoopers' `createdBy` equivalent is `created_by`** (set null when the account is deleted); nothing else about ownership is kept.

## 1. Engine `packages/core/src/plays/engine/`

- Copy of the engine and its tests. Tests pass unchanged (126).

## 2. Schema `packages/db/src/schema/plays.ts`

- Table `plays` and migration `0015_plays.sql`, exported from the schema index.
- Checks on court, extent, title, version and schema version; indexes on `scope_id` and on the library order.
- `documentation/database-diagram.mermaid` updated.
- Tests in `plays.test.ts` for the defaults and each constraint.

## 3. Domain module `packages/core/src/plays/`

- `types.ts`, `errors.ts` (`PlayError`), `rules.ts`, `schemas.ts`, `queries.server.ts`, `mutations.server.ts`.
- Queries: `listPlaysForAdmin` (search on the title, status and scope filters, 20 per page), `getNewPlayChoices`, `getPlayForEditing`, `getPlayForViewer`, `listPublishedPlaysForViewer` (for the block picker of plan 025).
- Mutations: `createPlay`, `updatePlay`, `duplicatePlay`, `deletePlay`.

## 4. Tests

- `rules.test.ts` and `schemas.test.ts` (no database), and `plays.server.test.ts` against the local database (create, update and conflicts, rights, duplicate, delete, list filters and paging, editing with issues, reader visibility).

## Verification

- `pnpm lint`, `pnpm -r typecheck` and the tests of `packages/core` and `packages/db` pass.
- The migration applies on the local database (`make db-migrate`).
