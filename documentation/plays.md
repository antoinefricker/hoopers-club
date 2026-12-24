# Plays

Reference for the plays module (plans 023, 024 and 025): animated basketball plays, called « systèmes de jeu » in the interface, that coaches draw in the administration and show on pages and posts. The domain code is in `packages/core/src/plays/`, the screens in `apps/pwa/app/features/plays/`, the public block in `packages/core/src/layouts/blocks/play.ts` and `apps/pwa/app/features/layouts/blocks/`.

The engine and the editor come from [phoopers](https://github.com/antoinefricker/phoopers), a standalone app, without its accounts, its Supabase storage and its English interface. Its code was ported, not depended on.

## What a play is

A play is one document, stored as JSON in `plays.data`, plus the columns that decide who sees it.

- **The document** (`Play`, `engine/types.ts`): a court (`fiba` or `nba`), an extent (the whole floor or one half), the players (attack and defence, numbered), and a tree of **branches**. The root branch is the main play; a child branch is a variant that forks from a **step** of its parent. A branch holds the **tracks** (the keyframes of each player and of the ball, with their time and position), the **steps** (named moments, « Écran haut », « Passe d'entrée ») and the **screens** (a player blocking for another during a time window).
- **Between two keyframes** a player runs, or dribbles, along a curve; the ball is either held by a player or free, and a pass or a shot is the ball going from one to the other. The engine (`engine/`, pure TypeScript with no server import) evaluates the document at any time: `stateAt`, `ballStateAt`, `spanKindAt`, `duration`. The server and the browser use the same code.
- **The title of the row is the name of the document**, and the id of the row is its id. The server rewrites both on every save (`normalizeDocument`), so a copy of the document never disagrees with its row. `court` and `extent` are copied out of the document into columns for filtering.
- **Issues.** `validatePlay` reports what is wrong with a document (a missing keyframe, a screen without a screener, a non-finite number). A play with issues can be saved as a draft, so a half-drawn play is never lost, but it cannot be published (`document_has_issues`). The editor lists the issues in a popover.

The sample `horns` (`packages/core/src/plays/samples/horns.ts`) is a complete play with a variant, used by the tests and the demo.

## Data model

Table `plays` (`packages/db/src/schema/plays.ts`, migration `0015_plays.sql`, in `database-diagram.mermaid`).

| Column                                   | Meaning                                                                                                                     |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `id`                                     | The id of the play, also the id inside the document.                                                                        |
| `title`                                  | Not blank, the limit of the titles of pages. It is the name of the document.                                                |
| `court`, `extent`                        | Copied from the document: `fiba` or `nba`, `full` or `half`.                                                                |
| `schema_version`                         | The version of the document format (`PLAY_SCHEMA_VERSION`), written with every row so a later format can be migrated.       |
| `data`                                   | The document, `jsonb`. Postgres keeps the keys in its own order, so never compare the text of two documents.                |
| `publication_status`                     | `draft`, `published` or `withdrawn`. A play has no dates: it is visible as soon as it is published.                         |
| `scope_id`                               | Null means no scope. A scope in use cannot be deleted (`restrict`).                                                         |
| `min_role`                               | Never null, `public` by default: the « Visible par » audience.                                                              |
| `version`                                | Optimistic concurrency: the form sends the version it loaded, and a save after someone else's save is refused (`conflict`). |
| `created_by`, `created_at`, `updated_at` | `created_by` is only a trace of the author, and lets an editor delete their own draft. A play has no owner.                 |

## Access

A play follows the access model of the posts, without the dates (`rules.ts`): the role that counts is the highest of the person's global role and their role on the play's scope.

| Action                | Who                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| Create and edit       | `editor` on the scope of the play (a global role for a play with no scope).                      |
| Publish and withdraw  | `manager` on the play. An editor sees the status disabled, and the server refuses a change.      |
| Delete                | `manager` on the play, or an `editor` for their own draft.                                       |
| Change the scope      | `manager` on the current scope and on the new one.                                               |
| Set « Visible par »   | Up to the role the person holds on the play, so nobody locks themselves out.                     |
| Read a published play | `canViewPublishedPlay`: published, and the audience reaches the viewer on the scope of the play. |

A refusal is a `PlayError` with a stable code (`not_found`, `forbidden` with a reason, `conflict`, `invalid_document`, `document_has_issues`, `invalid_input`), which the screens map to a French message. A play that a person cannot edit is left out of their library, and its address answers `403` or `404`.

## Core API

Every function takes the database (or a transaction) first and the actor second, except the public reads, which take the viewer (null for a visitor).

- Queries (`queries.server.ts`): `listPlaysForAdmin` (the plays the actor can edit, 20 per page, searched by title, filtered by status and scope), `getNewPlayChoices`, `getPlayForEditing`, `getPlayForViewer` (null unless published and visible), `listPublishedPlaysForViewer` (id and title, for pickers).
- Mutations (`mutations.server.ts`): `createPlay`, `updatePlay` (with the expected version), `duplicatePlay` (a draft, « copie » added to the title), `deletePlay`.
- `schemas.ts` reads the form (`playInputSchema`) and the document (`parsePlayDocument` keeps what the engine needs to read it, and leaves the rest to `validatePlay`).

## Administration

Under **Systèmes de jeu** in the administration, for `editor` and above:

- `/admin/systemes`: the library, a table with the title, the state, the date of the last change, « Visible par » and « Périmètre », a search by title, filters by state and scope, a duplicate button and a delete button. Rules of the lists in `CLAUDE.md` apply.
- `/admin/systemes/nouveau` and `/admin/systemes/:id`: the form. It is kept in line with the page and post forms: the tabs « Système » and « Publication et accès » in one callout (a new play opens on the first tab, an existing one with every tab closed), the back button, the delete button and the leave guard when the drawing or a field changed. A save after someone else's save is refused with a conflict message, and nothing is overwritten.
- `/admin/systemes/choix`: not a screen, the list that the block picker loads (see below).

The **drawing** is the « Dessin » section of the form (`features/plays/editor/`). The names of its parts (keyframe, step, screen bar, variant…) are fixed in the [glossary](plays-glossary.md). The editor state lives in the browser (`EditorContextProvider`); the form posts the drawing as a hidden `data` field, so the save is the ordinary save of the form and a play is never half saved.

- **Mode lecture / Mode édition** (Alt+Shift+E). Reading shows the court with its transport; editing adds the timeline and the tools.
- **The timeline** has one row for the ball and one for each player: drag a keyframe to move it in time, click the court at the playhead to add a position, drag a token to move it. The step ruler holds the steps; a step can be renamed, moved and removed. A screen is placed from a selected player.
- **Players** are added from the « + » menu of the transport (« Ajouter un attaquant », « Ajouter un défenseur »), renamed from the row menu and removed there.
- **Variantes.** « Bifurquer » creates a variant from the step being watched; the list of variants switches the one on the court.
- **Nouveau dessin** replaces the drawing with an empty one of a chosen court and lineup (empty, 3 against 3 or 5 against 5), and **Vider** empties the court and keeps the play. Both ask before erasing.
- **Keyboard.** Alt+Shift+E switches the mode, Delete removes the selected keyframe, Space plays and pauses. Saving is the button of the form; Alt+Shift+S is defined but not wired (see the backlog).

The player (`features/plays/view/`) is the court, the step caption, the transport (play, step back and forward, a scrubber) and the list of variants. It takes a play and nothing else, so the administration and the public site show the same thing.

## The `play` block

A page or a post shows a play through a **layout block** of type `play` ([layouts.md](layouts.md)). Its stored data is `{ playId: string | null }`: the id only, never a copy of the document.

- **A viewer receives** `{ play: { id, title, document } | null }`. The block is resolved when the page is read, so a play that is edited, unpublished or deleted changes on the page without saving it. `null` renders nothing.
- **Who sees it** is decided by the play, not by the page: `getPlayForViewer` applies `canViewPublishedPlay` to the play's own scope and audience. A person who may read the page but not the play gets an empty block. The scope of the play is not compared with the scope of the page when the page is saved: the worst case is an empty block, nothing leaks. (The gallery has the same question for images, still open in the [backlog](backlog.md).)
- **The editor** is a select of the published plays the author may see, loaded from `/admin/systemes/choix`. A saved choice that is no longer listed stays selected, labelled « Système non publié ou indisponible », so saving the page does not drop it silently.
- **Enabling.** The block type is enabled for pages and posts by the migration `0016_play_block_type.sql`; an admin can restrict it by scope or role in « Types de blocs ».

## Demo data

`packages/seed/data/plays.json` holds six sample plays, sorted by title. Four belong to a team through its scope: « Horns : entrée et écran » (`2026-coachs`, visible by editors, shown by the `play` block of the page `coin-des-coachs/systemes`, which names it by title), « Remise en jeu sous le panier : option écran » (`2026-sm1`), « Pick and roll côté fort » (`2026-sf1`) and « Contre-attaque en trois lignes » (`2026-u13-m`), the last three published and visible by members. Two belong to no scope: « Échauffement : passes en triangle » (published, public) and « Remise en jeu latérale » (draft, editors). The export sorts the keys of each document alphabetically, because the database does not keep their order. See `make db-seed` and `make db-export-seed`.

## Tests

- `packages/core/src/plays/`: the engine (curves, sampling, branches, validation, the acceptance play), the rules, the schemas and the database tests of the queries and mutations.
- `apps/pwa/app/features/plays/`: the view, the form and, in `editor/`, about 30 files for the timeline, the keyboard, forking, hiding, dialogs and the court layer.
- `apps/pwa/e2e/plays.spec.ts`: an editor draws and saves a play, a manager publishes, duplicates and deletes it; a scoped editor does not see another scope's play. `e2e/demo.spec.ts` checks the sample play on its page.
- The block: `packages/core/src/layouts/blocks.test.ts` and `layouts.server.test.ts` (the resolution for every kind of viewer), `features/layouts/blocks/play-*.test.tsx`.

## Known limits

The limits that came with phoopers (the interpolation, the forks, the accessibility of the court, the silent refusals of the editor) are in the « Plays » section of the [backlog](backlog.md), each with where it is and what it costs.
