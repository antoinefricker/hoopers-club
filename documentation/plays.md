# Plays

Reference for the plays module (plans 023, 024, 025 and 026): animated basketball plays, called « systèmes de jeu » in the interface, that coaches draw in the administration and show on pages and posts. The domain code is in `packages/core/src/plays/`, the screens in `apps/pwa/app/features/plays/`, the public block in `packages/core/src/layouts/blocks/play.ts` and `apps/pwa/app/features/layouts/blocks/`.

The engine and the editor come from [phoopers](https://github.com/antoinefricker/phoopers), a standalone app, without its accounts, its Supabase storage and its English interface. Its code was ported, not depended on.

## What a play is

A play is one document, stored as JSON in `plays.data`, plus the columns that decide who sees it.

- **The document** (`Play`, `engine/types.ts`): a court (`fiba` or `nba`), an extent (the whole floor or one half), the players (attack and defence, numbered), the balls, and a tree of **branches**. The root branch is the main play; a child branch is a variant that forks from a **step** of its parent. A branch holds the **tracks** (the keyframes of each player and of each ball, with their time and position), the **steps** (named moments, « Écran haut », « Passe d'entrée ») and the **screens** (a player blocking for another during a time window).
- **Between two keyframes** a player runs, or dribbles, along a curve; each ball is either held by a player or free, and a pass or a shot is a ball going from one to the other. The engine (`engine/`, pure TypeScript with no server import) evaluates the document at any time: `stateAt` (`players` and `balls`), `ballStateAt(timeline, ballId, t)`, `holderAt`, `spanKindAt`, `duration`. The server and the browser use the same code.
- **The title of the row is the name of the document**, and the id of the row is its id. The server rewrites both on every save (`normalizeDocument`), so a copy of the document never disagrees with its row. `court` and `extent` are copied out of the document into columns for filtering.
- **Issues.** `validatePlay` reports what is wrong with a document (a missing keyframe, a screen without a screener, a non-finite number). A play with issues can be saved as a draft, so a half-drawn play is never lost, but it cannot be published (`document_has_issues`). The editor lists the issues in a popover under a warning button that is shown only while there are any.

The sample `horns` (`packages/core/src/plays/samples/horns.ts`) is a complete play with a variant, used by the tests and the demo.

## The balls

A play holds any number of balls, up to 12 (`MAX_BALLS`). A ball is an entity like a player: it has its own track in every branch, its own row in the timeline, and it is held by at most one player at a time. The code is in `engine/ball.ts` (the engine) and `features/plays/editor/mutations/` (`balls.ts`, `keyframes.ts`).

- **The document.** `Play.balls?: Ball[]`, with `Ball = { id, number, label? }`, lists the balls. It is optional: a play stored before it existed has none, and `ballsOf(play)` reads that as the one ball it always had, `[{ id: 'ball', number: 1 }]`. `ballsOf` takes `balls: []` at its word: no ball at all. `Play.rowOrder?: EntityId[]` is the display order of the timeline, balls and players in one list. `rowOrderOf(play)` reads it by dropping unknown ids and appending the missing ones (the balls first, then the players in `players` order, which is the order of a play without `rowOrder`). `players` keeps the order of the roster, which `rowOrder` does not touch. Both fields are optional JSON, so there is no migration and `PLAY_SCHEMA_VERSION` stays `1`.
- **Ids and numbers.** The first ball keeps the id `ball`, so every stored play, fork and the sample read unchanged; the ones added later are `ball-<uuid>` (`isBallId`). The number belongs to the ball: it does not change when rows are reordered or another ball is removed, and the next ball gets the highest number plus one. A row is called « Ballon », « Ballon 2 » and so on (`ballLabel`), or by its `label` once renamed.
- **One ball per player.** `validatePlay` reports `player-holds-several-balls` when two balls are held by the same player over an interval of positive length, on any branch as it plays out (a ball kept after its last keyframe counts as held to the end of the play). Two balls meeting at one instant, a swap pass, is not a breach. Like the other issues, it lets a draft be saved and blocks publishing. `unknown-entity-track` reports a track that belongs to neither a player nor a ball of the list, and a repeated ball id is a `duplicate-id`. The messages are written in French in `validate.ts`. They name players, balls, variants and steps by their labels (`namesOf` in `engine/labels.ts`, the same naming rule as the screens: the coach's name, else « Attaque 2 », « Ballon 2 »), and an id that names nothing is kept as it is; a repeated id is followed by the id in brackets. Every id a message keeps is written between backticks (`idMark`), and the popover draws what is between them as `<code>`; the editor shows them, numbered, in the popover.
- **Dropping a ball on a player means they hold it** until a pass, a shot or another drop, which a single `{ attachedTo }` keyframe cannot say (the ball is held between two keyframes naming the same player). `holdBall` writes the drop and closes the hold on both sides, with a flight of `PASS_LEAD` (0.5 s):
  1. The previous holder of the ball (or the place it lay) keeps it until `PASS_LEAD` before the drop, then it flies for that long to the new holder.
  2. The new holder keeps it until `PASS_LEAD` before the next keyframe of that ball, when that one is not theirs, so the hold lasts until the next pass or shot starts.
  3. A release (a shot, or a loose ball) follows rule 1 only, and only when a player held the ball before.
  4. A gap shorter than `PASS_LEAD` puts the closing keyframe halfway, so it never lands on a used time. Nothing is written in the span a variant inherits, nor before its fork.

  A drop that would make a player hold two balls, the extension of rule 2 included, is refused on the court with « Ce joueur tient déjà un ballon. ».

- **Adding a ball.** The « + » menu of the transport has « Ajouter un ballon » (`addBall`), disabled with a tooltip at 12 balls. The new ball gets a loose keyframe at t=0 on the root branch, clear of what already stands at the centre, and its row goes first. A ball is a play-level thing: a variant edits a ball's track but cannot add a ball.
- **Rows.** A ball row has a drag handle, an eye and a menu (« Renommer … », « Supprimer … »), like a player row, and is moved with `moveRow`. Removing a ball (`removeBall`, after a confirmation) drops its track from every variant and its place in `rowOrder`; any ball can go, the first included, and a play may end with none. Removing a player releases every ball they held, at the place they were, on every branch.
- **On the court.** A ball is orange. From the second one it wears a small orange number badge at its upper right; the first has none, and neither has the row icon, so a play with one ball looks as it always did. A ball's drag target reads « Déplacer le ballon » (« … ballon 2 » for a numbered one), selecting a ball selects its row and the reverse, and hiding a row hides that ball and its paths only.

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
| `play_scopes`                            | The scopes of the play (link table, none means no scope). A scope in use cannot be deleted (`restrict`).                    |
| `min_role`                               | Never null, `public` by default: the « Visible par » audience.                                                              |
| `version`                                | Optimistic concurrency: the form sends the version it loaded, and a save after someone else's save is refused (`conflict`). |
| `created_by`, `created_at`, `updated_at` | `created_by` is only a trace of the author, and lets an editor delete their own draft. A play has no owner.                 |

## Access

A play follows the access model of the posts, without the dates (`rules.ts`): the role that counts is the highest of the person's global role and their role on any of the play's scopes.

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

- **Mode lecture / Mode édition** (Alt+Shift+E), the first button of the header of the form, before the delete button. Both the edit page of a system and the page of a new system open in edit mode. Reading shows the court with its transport; editing adds the timeline and the tools.
- **The timeline** has one row for each ball and one for each player, in the order of `rowOrder`, and any row can be dragged: drag a keyframe to move it in time, click the court at the playhead to add a position, drag a token to move it. The step ruler holds the steps; a step can be renamed, moved and removed. A screen is placed from a selected player.
- **Players and balls** are added from the « + » menu of the transport (« Ajouter un attaquant », « Ajouter un défenseur », « Ajouter un ballon »), renamed from the row menu and removed there.
- **Variantes.** « Bifurquer » creates a variant from the step being watched; the list of variants switches the one on the court.
- **Réinitialiser** is in the « … » menu (« Actions sur le dessin ») of the header of the form, between the mode button and the delete button (edit mode only). It replaces the drawing with an empty one of a chosen court and lineup (empty, without even the ball, 3 against 3 or 5 against 5), asks before erasing, and the system keeps its name. There is no separate « Vider »: the empty lineup does the same.
- **Keyboard.** Alt+Shift+E switches the mode, Delete removes the selected keyframe, Space plays and pauses. Saving is the button of the form; Alt+Shift+S is defined but not wired (see the backlog).

The player (`features/plays/view/`) is the court, the step caption, the transport (play, step back and forward, a scrubber) and the list of variants. It takes a play and nothing else, so the administration and the public site show the same thing.

## The `play` block

A page or a post shows a play through a **layout block** of type `play` ([layouts.md](layouts.md)). Its stored data is `{ playId: string | null }`: the id only, never a copy of the document.

- **A viewer receives** `{ play: { id, title, document } | null }`. The block is resolved when the page is read, so a play that is edited, unpublished or deleted changes on the page without saving it. `null` renders nothing.
- **Who sees it** is decided by the play, not by the page: `getPlayForViewer` applies `canViewPublishedPlay` to the play's own scope and audience. A person who may read the page but not the play gets an empty block. The scope of the play is not compared with the scope of the page when the page is saved: the worst case is an empty block, nothing leaks. (The gallery has the same question for images, still open in the [backlog](backlog.md).)
- **The editor** is a select of the published plays the author may see, loaded from `/admin/systemes/choix`. A saved choice that is no longer listed stays selected, labelled « Système non publié ou indisponible », so saving the page does not drop it silently.
- **Enabling.** The block type is enabled for pages and posts by the migration `0016_play_block_type.sql`; an admin can restrict it by scope or role in « Types de blocs ».

## Demo data

`packages/seed/data/plays.json` holds seven sample plays, sorted by title. Four belong to a team through its scope: « Horns : entrée et écran » (`2026-coachs`, visible by editors, shown by the `play` block of the page `coin-des-coachs/systemes`, which names it by title), « Remise en jeu sous le panier : option écran » (`2026-sm1`), « Pick and roll côté fort » (shared by two teams, `2026-sf1` and `2026-sm1`) and « Contre-attaque en trois lignes » (`2026-u13-m`), the last three published and visible by members. Three belong to no scope: « Échauffement : passes à deux ballons » (published, public; three players pass two balls around a triangle on a half court, the sample that uses several balls), « Remise en jeu latérale » (draft, editors) and « Tous les problèmes du dessin » (draft, editors; a deliberately broken document that triggers 20 of the 22 issue codes of `validatePlay`, to see the problems button with a full list. `malformed-play` stops the other checks and `unknown-root-branch` needs a play with no root, so neither can share the document; opening one of its broken variants from the list crashes the editor, see the backlog). The export sorts the keys of each document alphabetically, because the database does not keep their order. See `make db-seed` and `make db-export-seed`.

## Tests

- `packages/core/src/plays/`: the engine (curves, sampling, branches, validation, the acceptance play), the rules, the schemas and the database tests of the queries and mutations.
- `apps/pwa/app/features/plays/`: the view, the form and, in `editor/`, about 30 files for the timeline, the keyboard, forking, hiding, dialogs and the court layer.
- `apps/pwa/e2e/plays.spec.ts`: an editor draws and saves a play, a manager publishes, duplicates and deletes it; a scoped editor does not see another scope's play. `e2e/demo.spec.ts` checks the sample play on its page.
- The block: `packages/core/src/layouts/blocks.test.ts` and `layouts.server.test.ts` (the resolution for every kind of viewer), `features/layouts/blocks/play-*.test.tsx`.

## Known limits

The limits that came with phoopers (the interpolation, the forks, the accessibility of the court, the silent refusals of the editor) are in the « Plays » section of the [backlog](backlog.md), each with where it is and what it costs.
