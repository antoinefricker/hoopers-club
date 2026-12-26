# Plan 027 — Plays: path display

Status: planned

Source: a crowded drill is hard to read under its arrows, dribble waves and passes, and today the only way to clear them is to hide the players one by one; with several balls, the number tags sit apart from the balls they name. Builds on plans [023](023-plays-engine-and-data-12-2026.md) to [026](026-multiple-balls-12-2026.md).

## Goal

1. An outline icon button over the court panel, in the editor and in the play viewer, picks how paths are shown: **current step** only (the default), **all**, or **none**. Tokens, floor and step caption stay in every mode.
2. A **pass** is drawn dotted and a **shot** as a continuous line, so the two read differently.
3. In edit mode, a second icon button shows the **handles of the Bézier curves** of the selected player's path, and a handle can be **dragged** on the court to reshape the curve.
4. The display mode and the handles button are **remembered** between visits.
5. When a play has more than one ball, **every ball** on the court shows its number, drawn **inside the ball** as a numeral, not as a badge beside it. A play with one ball shows no number.

## Out of scope

- Handles of a ball's path (its spans end on a carrier, not on a position), mirrored handles (same length on both sides), a per-keyframe smooth or corner setting, and undo.
- Handles of a keyframe the current variant does not own (before its fork): they are drawn faded and cannot be dragged.
- The number of a ball in the timeline gutter: its row keeps the name it has (« Ballon N »).
- Hiding one kind of path (cuts, dribbles, passes) or one player's paths. Hiding a player already hides their paths and token.
- Any change to the play document, the engine data model or the database.
- The other parts of the « A shot looks like a pass… » backlog item (very short dribble, `context-stroke` arrowheads): they stay open.

## Backlog items it touches

Read `documentation/backlog.md` before starting:

- **« A shot looks like a pass, and a very short dribble looks like a run »** (Plays): partly resolved by section 2 (the shot gets its own symbol). The item is **not** deleted: reword it in the commit of section 2 to keep only what stays open (short dribble, `context-stroke` markers, taper over half the length), and name it in the commit message.
- **« The court and the paths are hard to read for some people… »**: untouched. The new symbols keep the same stroke colours and add no new contrast problem.
- **« A hold keyframe between two moving spans makes the player drift »**: not resolved here, but the handles make it visible and a coach can now fix it by hand (drag or reset the handles onto the point); mention it in the PR. The item stays open because the sample still needs its `hold()` workaround.

No other open item concerns this change.

## Global constraints

- Branch `feat/pathes`, cut from `main`. This plan file is committed first as `docs: add plan 027 — Plays: path display` (with its `index.md` entry), then one commit per section below.
- Pure view state: **no schema change, no migration**, nothing reaches the play model. `database-diagram.mermaid` is not touched.
- The engine stays pure TypeScript with no server import; `packages/core` gets no change except, if needed, a helper that classifies a ball flight (section 2).
- French-only user text written inline; code, identifiers and comments in English. Icon buttons have an `aria-label` and are outlined like the other view controls (`TimelineZoomControls`).
- Run `pnpm lint` and prettier before each commit. Tests first, each section ends green. Run the suite and record the passing total in the PR summary.
- This touches `apps/pwa/app/features/plays/editor/`, so `make plays-figures` must be run before any PR (hook-enforced).

## Decisions

- **State in one context.** A `PathDisplayContext` holds `{ mode: 'all' | 'step' | 'none'; handles: boolean }`, provided next to `HiddenEntitiesContextProvider` in `PlayView` and `PlayEditor`. The controls are HTML and sit outside the court `svg` (its descendants are presentational); the layers inside it read the context. The default is mode `step` and no handles, in the provider, in the stored-value fallback and without any provider. The existing `PathLayer` tests, which render without a provider and expect the whole play, set mode `all` explicitly.
- **One button for the mode.** A single icon button (lucide `Route`, crossed out when mode is `none`) opens a small menu with three radio items: « Tracés en cours » (default), « Tous les tracés », « Aucun tracé ». Its `aria-label` names the state (« Affichage des tracés : tracés en cours »). Use the existing dropdown-menu component if `~/components/ui` has one, else `Popover` with a radio group.
- **Placement.** Bottom right of the court panel, inside the `relative` container, clear of the step caption (left) and of the editor's court hint (top right). The handles button, in edit mode only, sits left of it. One shared `CourtDisplayControls` component renders both so the screens cannot drift.
- **« Current step ».** A step is one movement: a span of a player or a ball, from one keyframe to the next, or a screen set at an instant (not a labelled `Step` of the timeline). Each player and each ball has its own current step: the latest of its movements that has started at the playhead. It stays drawn after it ends, until the next one starts. An entity whose first movement has not started shows that first movement, so no player or ball is left without a path.
- **Performance rule kept.** `PathLayer` is static and re-renders only on a new timeline. It must not re-render every frame in `step` mode: the playback clock is an external store whose snapshot is the list of current-step keys, so the layer re-renders only when a movement starts. Geometry strings stay memoised on the timeline; the filter is applied at render.
- **Ball numbers.** The court shows a ball's number only when the play has several balls (`timeline.balls.length > 1`), and then on **every** ball, the first included (« 1 »), so no ball is left unnamed. The number is a numeral centred **in** the ball, replacing the badge (`data-testid="ball-number"` replaces `ball-badge`). A ball with a number is drawn larger than the plain ball (radius about 0.3 m against 0.18 m, one shared constant), because 0.18 m cannot carry a legible digit; a play with one ball keeps today's plain disc and radius. The numeral is dark (`#1b1b1b`) on the orange, which clears 4.5:1, where white on `#fd7e14` does not; two-digit numbers use a smaller font size. `BallSymbol` takes `number` only when the caller decides it is shown, so the rule « several balls » lives in the two callers (`token-layer.tsx`, `court-edit-layer.tsx`, including the drag ghost) through one helper, not in the symbol. The held-ball offset and the ball's hit radius are re-checked with the larger ball so the carrier's own number stays readable and the ball stays grabbable.
- **Pass and shot.** A flight is a **pass** when the ball ends it attached to a player, a **shot** when it ends on a free position (the basket or the floor). This is derived from the ball's keyframes, with no new field. Pass: dotted (`strokeDasharray="0.02 0.22"` with round caps, so it reads as dots, not today's dashes). Shot: solid stroke, same orange, same arrowhead. If the sample plays show a flight that does not fit this rule, stop and settle it with the user before coding.
- **Handles shown.** For the **selected player** only (a crowd of handles is unreadable), draw for each of their spans, in edit mode, the resolved control points of `PreparedSpan`: a line from `p0` to `p1` and a handle at `p1`, a line from `p3` to `p2` and a handle at `p2`. Reading them from the spans means a handle is drawn where the curve really bends, whether the keyframe stores `handleOut`/`handleIn` or the engine derived them. They follow the display mode's filter (`step` keeps the current movement's spans); with mode `none` the handles button is disabled, with a `title` that says why. Team colour, handles as small filled circles, lines at reduced opacity.
- **Handles dragged.** A handle belongs to a keyframe: `p1` is the `handleOut` of the span's start keyframe, `p2` the `handleIn` of its end keyframe. Dragging writes that field on that keyframe, in the current variant, as an absolute court point (the stored form: `Keyframe.handleOut` / `handleIn` are positions, not offsets). The gesture is the one of the token drag: a press selects nothing new, moves past `DRAG_SLOP_PX` become a drag, a line and handle ghost follow the pointer through attributes (no render per move), and the **write happens once, on release**, so the branch is re-resolved once. The point is clamped to the court (`clampToCourt`). **Smooth by default:** the keyframe's other handle follows, on the line through the keyframe and on the other side, keeping its own length (`smoothOpposite`), and both are written in one change (`setHandle` takes the other point as an optional argument). Holding Shift moves the handle alone, which makes a corner. A keyframe with a handle on one side only (the first or last of a path) has nothing to follow.
- **Which handles can move.** Only a handle whose keyframe exists in the current variant's own track at a time not before the fork (`writable`). The others (inherited keyframes, and the anchor the resolver adds at a fork) are drawn faded, with no pointer events. Balls have no handles (see out of scope).
- **Reset a handle.** A double click on a handle removes the stored field, so the engine's derived handle applies again. This is how a coach undoes a reshaping, and how the hold keyframe drift is cured by hand.
- **Hit targets.** The handles are drawn by a layer **above** the edit layer's token targets inside the court `svg`, with a hit circle of 0.35 m (a little over the drawn handle, 0.12 m), so a handle sitting over a token still takes the press. Edit mode and `handles` on only; the layer is not rendered otherwise, whatever is stored.
- **Remembered choice.** `mode` and `handles` are stored in `localStorage` under one versioned key (`hoopers-club:plays:path-display:v1`), read in an effect after mount (the app is server-rendered, so a first render that read it would mismatch) and written on change. An unreadable or invalid value means the default. Storage that throws (private mode) is ignored.
- **Mode kept across edit and play.** Unlike hidden entities, which are cleared outside edit mode because their control is in the timeline, these controls are on the court in every mode (handles aside), so the choice stays through a trip between modes.

## Sections

### 1. Display state (`apps/pwa/app/features/plays/view/`)

- [ ] `use-path-display-context.ts`: context, `PathDisplay` type, default value, hook that does not throw without a provider.
- [ ] `path-display-context-provider.tsx`: state, memoised value, persistence as decided above.
- [ ] `path-display-storage.ts`: `readPathDisplay` / `writePathDisplay`, validation of the stored value.
- [ ] Tests: default is `step` with no handles; set mode and handles; invalid or missing storage falls back to the default; a throwing storage does not break the provider; the stored value is applied after mount.

### 2. Pass and shot symbols

- [ ] `geometry/paths.ts`: `BallSegment` gains `flight: 'pass' | 'shot' | null` (null when held), computed from the keyframe that ends the flight. Tests in `geometry` for a pass to a player, a shot to a free point, and a held ball.
- [ ] `path-symbols.ts`: the dotted and solid stroke constants, with the reasoning in a comment like the dribble ones.
- [ ] `path-layer.tsx`: pass dotted, shot solid; `data-flight` attribute on `ball-path` for tests.
- [ ] Update `path-layer.test.tsx`; reword the backlog item as described above.

### 3. Ball numbers

- [ ] `view/player-symbol.tsx`: `BallSymbol` draws the numeral inside the ball, larger radius when numbered, and drops the badge constants. Helper `ballNumberShown(balls)` (several balls) used by both layers.
- [ ] `token-layer.tsx` and `editor/court-edit-layer.tsx` (tokens, hit targets, ghost): pass the number when the helper says so.
- [ ] Tests first: update `token-layer.test.tsx` and `court-edit-layer.test.tsx` from `ball-badge` to `ball-number`; every ball, the first included, is numbered with two balls; none is with one; removing the second ball takes the numbers away; the ghost carries the number; a held numbered ball does not hide its carrier's number.

### 4. Display modes

- [ ] `path-layer.tsx`: `none` renders nothing; `step` keeps, for each player, ball and screener, its current step (players' segments, ball flights and screen marks); `all` is unchanged. Hooks stay unconditional.
- [ ] A pure helper `currentStepKeys(items, t)` returning the key of each group's current step, with its tests (before the first movement, between two, after the last, one group not moving with another).
- [ ] Tests: each mode against a play with two movements; `step` mode changes with `seek`; a frame advance inside one movement does not re-render the layer (render counter).

### 5. Controls and handles shown

- [ ] `court-display-controls.tsx`: the mode menu, and in edit mode the handles toggle (`aria-pressed`, « Afficher les poignées » / « Masquer les poignées »; disabled when the mode is `none`).
- [ ] `handle-layer.tsx` (in `editor/`): the selected player's control points as decided, read-only drawing first. Rendered by `PlayEditor` as a child of `PlayCanvas`, after `CourtEditLayer` so it is on top.
- [ ] Tests: menu labels and the three choices; handles button absent in play mode and disabled in mode `none`; handles drawn at `p1`/`p2` of each span of the selected player and none without a selection; derived handles are drawn too; a faded, inert handle for an inherited keyframe.

### 6. Dragging a handle

- [ ] `mutations/keyframes.ts`: `setHandle(play, branchId, playerId, t, which: 'in' | 'out', point)` and `resetHandle(play, branchId, playerId, t, which)`. Both refuse (return `play`) when the keyframe is not in that branch's own track, when `!writable`, for a ball, for an attached keyframe, or for a non-finite point. Export from `mutations/index.ts`.
- [ ] Tests first: sets the field and nothing else; keeps the other handle and the other keyframes; refused before the fork, for a ball, for an unknown time; reset removes only the named field; result stays sorted and valid (`validatePlay` reports nothing new).
- [ ] `editor-context-provider.tsx` and `use-editor-context.ts`: `setHandle` and `resetHandle` next to `setKeyframe`.
- [ ] `handle-layer.tsx`: the drag gesture (slop, ghost by attribute, one write on release, clamp to court, cancel restores), the double click reset, `touchAction: none`, grab cursor, hover outline in the style of the token targets.
- [ ] Tests: a drag writes one `handleOut` or `handleIn` and the curve through the keyframes does not move; a drag shorter than the slop writes nothing; cancel writes nothing; a drag past the court edge is clamped; double click resets; an inert handle does not react; the pointer events of a handle do not select or move the token under it.

### 7. Wiring

- [ ] `play-view.tsx` and `editor/play-editor.tsx`: wrap in `PathDisplayContextProvider`, render the controls inside the court panel next to `StepCaption`. Tests: present in both screens; the choice survives edit ↔ play; a fresh visit with nothing stored opens in `step` mode.

### 8. Documentation

- [ ] Describe the modes, the ball numbers, the pass and shot symbols, the handles button, dragging and the double click reset in the plays glossary, and recapture its figures with `make plays-figures` (app running with `make dev`, demo content seeded).
