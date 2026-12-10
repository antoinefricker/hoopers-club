# Plan 014 — Scope slugs and display labels

Status: draft, to review

Source: `documentation/kickoff.md` (Access module: scopes are named and unique) and a request from the product owner: scope names are slugified, and a scope has a separate display label.

## Goal

A scope has two texts. Its **label** is what people read (`Équipe Jeunes`): free text, kept as typed, shown in every list, select, badge and message. Its **name** is its identifier, always a slug (`equipe-jeunes`): lower case letters and digits separated by single hyphens. An administrator types the label, sees the slug that will be stored, and can change it before sending. After this plan no screen shows a slug where a person expects a name, and no scope created or renamed has a name that is not a slug.

## Out of scope

- Rewriting the names already in the database. They stay as they are (decision of the product owner): the migration copies each existing name into its new label, so nothing changes on screen, and the name of an old scope becomes a slug the next time an administrator saves it (see "Backlog items touched").
- Using the slug anywhere other than the scopes screen: no URL, no filter and no API uses it yet. It is the stable identifier a later feature (a scope in a path, an export, an import) can rely on.
- Sharing one slug helper with the page slugs. Both use the same alphabet, but pages validate and refuse where scopes normalize, and `pages` already imports from `access`, so a shared helper can be extracted later without changing behavior.
- Translating labels: the product is French only.

## Global constraints

Every section below carries these requirements.

- The slug rule is one pure function, `slugifyScopeName(input)`, in `packages/core/src/access/`, with no database and no request, so the web app (live preview), the mutations and the tests apply the same logic.
- Slugifying: Unicode normalization (NFD), accents and other combining marks removed, lower case, every run of characters that is not a letter or a digit becomes one hyphen, hyphens at both ends removed, then cut to 60 characters without leaving a trailing hyphen. `œ` and `æ` become `oe` and `ae`, `ß` becomes `ss`. The result matches `^[a-z0-9]+(?:-[a-z0-9]+)*$`. The function is idempotent: slugifying a slug returns it unchanged.
- The label is trimmed and 1 to 60 characters, with inner spaces collapsed to one. It keeps its capitals, accents and punctuation.
- The name is optional on input: left empty, it is the slug of the label. Typed, it is slugified. Either way it is at most 60 characters and a name that slugifies to nothing is refused with a French message that says what is expected.
- The normalization lives in the schemas, so `createScope` and `renameScope` apply it whoever calls them (a form, the worker, a test). A forged request cannot store a name that is not a slug.
- Both texts are unique whatever their case: `scopes_name_lower_unique` stays, and `scopes_label_lower_unique` is added, so two scopes never look the same in a select. A refusal says which one is taken.
- Every place that shows a scope shows its **label**. The fields that carry it are renamed `scopeLabel` (and `label` on a scope), so the compiler finds every use and a slug is never shown by mistake.
- All user-facing strings are French, written in the code. Code, identifiers, comments, commit messages and documentation are English.
- Database-backed tests create their client in a `beforeAll` hook and skip without `DATABASE_URL`.
- Each top-level section below is one commit.

## Decisions taken in this plan

- **Two fields, the slug follows the label.** In the forms, the label is typed first and the name is pre-filled from it until the person edits the name by hand. The preview of the stored slug is the name field itself, so there is one thing to read. This was chosen over a hidden slug (a person could not fix an ugly one) and over a slug typed alone (it is the free text people want to read).
- **Normalize, do not refuse.** Any text typed in the name field is converted to a slug; only an empty result is refused.
- **The name can be changed.** Nothing references a scope by name (everything uses the id), so renaming the slug breaks nothing today. Whoever starts using the slug in an address or an import adds the rule that it must stay stable.
- **The migration only adds a column.** `label` is added, filled with the current `name` of each row, then made `NOT NULL` and unique. No data is lost and no collision can happen, since the names were already unique whatever their case.
- **Renaming to the same slug or label is not a conflict.** The update runs by id, and a unique index ignores the row itself, so `Equipe` renamed to `equipe` works.
- **The action echoes the label.** The success messages use the scope returned by the mutation (`Le périmètre « Équipe Jeunes » a été créé.`).
- **Order follows the label.** Lists of scopes are sorted by lower case label, since that is what people scan.

## 1. Slug rule in core

Commit: `feat: add the slugify rule for scope names`

- `packages/core/src/access/slug.ts`: `slugifyScopeName(input: string): string` and the `SCOPE_NAME_MAX_LENGTH` constant (60) that `schemas.ts` reuses. It imports nothing from `apps/*`, nothing server-only and no zod, so the web app can import it in the browser as it already does for `access/rules`.
- `packages/core/src/access/slug.test.ts`.

Done when the tests show: accents and capitals (`Équipe Jeunes` gives `equipe-jeunes`, `Été 2026` gives `ete-2026`); ligatures and `ß`; apostrophes, underscores, dots and runs of spaces or symbols become one hyphen; hyphens at both ends are removed (`--U13 !` gives `u13`); digits are kept; an already valid slug is returned unchanged (idempotent, checked on a list); a text with only symbols or spaces gives an empty string; a long text is cut at 60 characters and never ends with a hyphen; emoji and non-Latin letters are dropped (`Équipe 🏀` gives `equipe`, a text with no Latin letter or digit gives an empty string).

## 2. Database schema

Commit: `feat: add a label column to the scopes`

- `packages/db/src/schema/access.ts`: `scopes.label` (`text`, not null) and the unique index `scopes_label_lower_unique` on `lower(label)`, next to `scopes_name_lower_unique`. The comment of the table says that `name` is the slug and `label` the text shown.
- Migration generated with `make db-generate`, then completed by hand in this order: add the column as nullable, `UPDATE scopes SET label = name`, set it `NOT NULL`, create the unique index. Checked on a database that already holds scopes, not only on an empty one.
- Test helpers that insert a scope directly now give a label. Ten files do (`packages/db/src/schema/{access,layouts,media,pages}.test.ts`, `packages/core/src/{access/access.server,access/invitations.server,layouts/layouts.server,media/media.server,pages/pages.server}.test.ts`, `apps/pwa/e2e/support/fixtures.ts`), and `createScope` is changed in section 3.
- `documentation/database-diagram.mermaid` updated and shown to the user for review (guideline).

Done when: `make db-reset` applies the migration, and a test shows that a scope without a label is refused, that two labels equal whatever their case are refused (`scopes_label_lower_unique`), that a name can still repeat a label of another scope without conflict, and that the migration, run on rows made before it, leaves each label equal to its former name.

## 3. Validation, mutations and queries

Commit: `feat: store scope names as slugs and add their labels`

- `packages/core/src/access/schemas.ts`: `scopeLabelSchema` (trim, collapse spaces, 1 to 60, same French messages as today) and `scopeNameSchema` (trim, slugify, refuse an empty result with `Saisissez un identifiant avec au moins une lettre ou un chiffre.`). A `scopeInputSchema` takes `{ label, name? }` and fills a missing or empty name with `slugifyScopeName(label)`, refusing the pair when that is empty too.
- `packages/core/src/access/mutations.server.ts`: `createScope(db, actorId, input)` and `renameScope(db, actorId, scopeId, input)` take `{ label, name? }` and store both. The unique violations map to `scope_name_taken` (existing) and the new `scope_label_taken`, told apart by the constraint name. Deleting a scope does not change.
- `packages/core/src/access/errors.ts`: the new code. `apps/pwa/app/features/access/access-errors.ts`: its message, `Un périmètre porte déjà ce libellé.`, and the message of `scope_name_taken` becomes `Un périmètre porte déjà cet identifiant.`
- Queries that return a scope text return the label: `listScopes` gives `{ id, name, label }` ordered by lower case label; the assignment, invitation and layout block type queries (`access/queries.server.ts`, `layouts/queries.server.ts`) return `scopeLabel` instead of `scopeName`, and `layouts/types.ts` follows. Sorting by scope in those queries uses the label.
- Tests in `schemas.test.ts` and `access.server.test.ts`: `createScope` and `renameScope` store the label as typed and the name as a slug, and return both; an empty name takes the slug of the label; a typed name is slugified; two texts that give the same slug (`Équipe` and `equipe`) answer `scope_name_taken` and two equal labels `scope_label_taken`; a text of only symbols is refused and stores nothing; renaming a scope to its own lower case label works; the queries return the label and sort by it; the invitation, assignment and deletion tests keep passing.

Done when: `make test` passes and a database test proves that no path through `createScope` or `renameScope` stores a name that is not a slug.

## 4. Screens

Commit: `feat: show the label of a scope and let it be edited with its slug`

- `apps/pwa/app/features/scopes/scopes-screen.tsx`: the create form and the rename dialog get two fields, `Libellé` and `Identifiant`. The identifier is pre-filled from the label with `slugifyScopeName` until the person types in it, shows the converted text as they type, and an empty result gets `Aucun identifiant enregistrable : saisissez au moins une lettre ou un chiffre.` (the button stays enabled, the server answers the same). The table lists the label, with the identifier in a smaller muted column. Both fields have a label element and an `aria-describedby` help text, and the preview is announced politely.
- Every other place that shows a scope switches to the label (found by the rename of the fields, so the compiler lists them): `features/layouts/block-types-screen.tsx`, `features/media/media-screen.tsx` (the filters, the upload and edit selects, the badge), `features/pages/page-form.tsx`, `page-options.ts` and `pages-screen.tsx`, `features/access/roles.ts` (`assignmentLabel`) with `features/users/users-list.tsx`, `lib/account.server.ts`, and the loaders that pass the list (`admin.pages.nouvelle.tsx`, `admin.pages.$id.tsx`, `admin.pages._index.tsx`, `admin.medias.tsx`, `admin.invitations.tsx`, `admin.utilisateurs.$id.tsx`, `admin.types-de-blocs.tsx`, `auth.invitation.$token.tsx`).
- `apps/pwa/app/routes/admin.perimetres.tsx`: reads `label` and `name` from the form and answers with the stored label.
- Tests: the scopes screen shows the pre-filled identifier, stops following the label once the identifier is edited, shows the empty-result message and lists label and identifier; the route test checks the answer, a taken label and a taken identifier; one test per other screen above checks that the label, not the slug, is shown.

Done when a person types `Équipe Jeunes` and sees `equipe-jeunes` appear, the scope is listed as `Équipe Jeunes`, and the media, pages and users screens show `Équipe Jeunes` too.

## 5. End-to-end

Commit: `test: cover the creation of a scope with a label end to end`

- One scenario in the existing admin e2e suite: an admin creates a scope from a label with capitals and accents, sees the identifier before sending, finds the label in the list, picks it in another screen that lists scopes (the media upload form), and sees the label, not the slug, in the media badge.
- `apps/pwa/e2e/support/fixtures.ts` gives labels to the scopes it creates.

Done when `make test-e2e` passes locally and in CI.

## 6. Documentation and backlog

Commit: `docs: document scope slugs and labels`

- `documentation/kickoff.md`, Access module: scopes are named and created by an administrator; "unique name" becomes "a unique name (a slug, the identifier) and a unique label (the text shown)".
- `README.md` only if it describes scope names (checked while building; the Makefile is not touched, so its documentation stays).
- `documentation/backlog.md`: the item below, under "Accounts and access".
- `documentation/roadmap.md`: a row for plan 014 in the table and a short entry in "Scope of each plan", with its schema change (`scopes.label`).

## Review focus

- That `slugifyScopeName` is idempotent and always matches `^[a-z0-9]+(?:-[a-z0-9]+)*$` or is empty, since the unique index and the page rules rely on it.
- That the migration is lossless on a database with data: label equal to the old name for every row, no failure on the `NOT NULL` or the unique index.
- That nothing stores a scope without the schemas: search for `insert(scopes)` and `set({ name` outside `createScope` and `renameScope` (the test helpers insert rows on purpose and may keep non-slug names to cover the old data).
- That no screen shows `scope.name` where it means the text for a person: after the rename of the fields, a search for `.name` on scopes in `apps/pwa` finds only the scopes screen.
- That the preview in the browser and the stored name come from the same function, so they cannot disagree.
- The French wording of the labels, the help texts and the messages.

## Backlog items touched

No open item concerns scope names or labels. This plan adds one:

| Item                                                                                                                                                                                                                                                                                                                                                                | Impact | Where                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------- |
| **Scope names created before plan 014 are not slugs.** They keep their capitals, accents and spaces in `name` (and the same text in `label`), so the identifiers mix both forms, and a new identifier `partenaires` is refused while `Partenaires` exists. Rewrite them in a migration (resolve collisions with a numeric suffix) or save each one from the screen. | Low    | `packages/db/migrations`, `packages/core/src/access/mutations.server.ts` (`renameScope`) |

## Points to confirm

1. **Plan index.** 014 is the next free number in the roadmap (009 to 013 are reserved). Confirm, or renumber.
2. **Old names.** The migration leaves `name` as it is and copies it into `label`. The alternative is to also slugify `name` in the migration (lossless now that the label keeps the readable text), which needs `unaccent` or a hand-written conversion in SQL and a rule for collisions. Left out to keep the migration simple; say if you want it in.
3. **Unique labels.** Two scopes cannot share a label, whatever its case. Drop `scopes_label_lower_unique` if the club wants the same label on two scopes (it would then look identical in every select).
4. **Editable identifier.** The slug can be changed after creation. Say if it should be fixed once created.
5. **Wording.** The exact French labels, help texts and messages, to be settled with the first screen.
