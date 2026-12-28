# Plays glossary

The common language for the parts of the play editor (the plays area of the administration). Use these names in tickets, reviews, plans, tests and conversations, so that "the little square on the line" is never what we say.

Each part has a **number**. The same number is used in the figures, in the index tables and in the entries, so "20" always means a keyframe, whichever figure shows it. The numbers are a way to point at things, not an order of importance.

The **term** is the English name of the part. The interface is French-only and keeps its own labels, which the figures show: the terms here are not translations to display. The **code** column gives the name in the code and the data, which differs on purpose in a few places (see [Words that are easy to confuse](#words-that-are-easy-to-confuse)). Behind the vocabulary, the document model is in [plays.md](plays.md#what-a-play-is).

All figures are captured from the real editor, in edit mode, on the sample play "Horns" (`make db-seed`). The sample has one ball, so figures 1 to 3 add a second one in the editor, held by Attaque 4 (nothing is saved): it shows the second ball row, its possession bar and its number. See [Keeping the figures true](#keeping-the-figures-true).

## How the screen is organised

![Figure 1: the drawing section in edit mode](assets/plays-editor/figure-1-overview.png)

_Figure 1. The drawing section of the play form, in edit mode._

| #   | Term                          | Code                                   | What it is                                                                                  |
| --- | ----------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | [Drawing](#1-drawing)         | the `Play` document                    | The section of the form that holds the editor: everything that is drawn and animated.       |
| 2   | [Mode](#2-mode)               | `mode: 'play' \| 'edit'`               | The button that switches between play mode and edit mode.                                   |
| 3   | [New drawing](#3-new-drawing) | `createPlay`                           | Replaces the drawing with an empty one on a chosen court.                                   |
| 4   | [Clear](#4-clear)             | `clearPlay`                            | Empties the drawing and keeps the court and the name.                                       |
| 5   | [Variants](#5-variants)       | `EditableBranchTree`                   | Opens the variant list. Detailed in figure 4.                                               |
| 6   | [Transport](#6-transport)     | `EditorTransport`, `PlaybackTransport` | The row of playback buttons, with the add menu in edit mode. Detailed in figure 2.          |
| 7   | [Timeline](#7-timeline)       | `Timeline`                             | The time axis and everything that sits on it: scrubber, ruler, rows. Edit mode only.        |
| 8   | [Court](#8-court)             | `Court`, `PlayCanvas`                  | The drawn floor with the players, the balls and their paths. Detailed in figure 3.          |
| 9   | [Issues](#9-issues)           | `IssuesButton`, `validatePlay`         | The warning button that lists what is wrong with the drawing. Shown only when something is. |
| 10  | [Zoom](#10-zoom)              | `TimelineZoomControls`                 | The "−" and "+" buttons that zoom the time axis.                                            |

## The timeline

![Figure 2: the timeline](assets/plays-editor/figure-2-timeline.png)

_Figure 2. The timeline, zoomed out to show the whole play._

| #   | Term                                         | Code                            | What it is                                                                                                              |
| --- | -------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 11  | [Add menu](#11-add-menu)                     | the "+" menu                    | Adds a step, an attacker or a defender.                                                                                 |
| 12  | [Scrubber](#12-scrubber)                     | scrubber                        | The slider on the time axis. Drag it, or use the step buttons, to move through the play.                                |
| 13  | [Step mark](#13-step-mark)                   | `step-mark`                     | A tick on the scrubber at the time of a step. The scrubber snaps to it.                                                 |
| 14  | [Step ruler](#14-step-ruler)                 | `StepRuler`                     | The row above the player rows that holds the steps.                                                                     |
| 15  | [Step](#15-step)                             | `Step`, `step-bar-*`            | A named moment of the play, drawn as a grey bar with its name, a pencil, a cross and two handles.                       |
| 16  | [Row](#16-row)                               | `TimelineRow`, `timeline-row-*` | One horizontal track: a ball, or one player. Holds their keyframes and bars.                                            |
| 17  | [Row drag handle](#17-row-drag-handle)       | drag handle                     | The six dots that reorder a player's row.                                                                               |
| 18  | [Visibility toggle](#18-visibility-toggle)   | `hidden` entities               | The eye: hides or shows a player (or a ball) on the court, without removing them.                                       |
| 19  | [Row menu](#19-row-menu)                     | row actions                     | The "…" menu of a player's row: rename, remove.                                                                         |
| 20  | [Keyframe](#20-keyframe)                     | `Keyframe`                      | A small box on a row: where the player (or the ball) is at that time. The unit that is dragged in time.                 |
| 21  | [Possession](#21-possession)                 | `possession-*`                  | The orange bar on a ball row, named after the player who holds that ball. Drawn from that ball's keyframes, not stored. |
| 22  | [Flight](#22-flight)                         | `flight-*`                      | The orange bar on a ball row while it travels between two players or to the basket. Labelled as a pass or a shot.       |
| 23  | [Dribble](#23-dribble)                       | `dribble-*`                     | The teal bar on a player's row while they move holding a ball. Drawn from the ball's keyframes, not stored.             |
| 24  | [Screen bar](#24-screen-bar)                 | `ScreenEvent`, `screen-bar-*`   | The blue bar on the row of the player who sets a screen. Its length is how long the screen holds.                       |
| 25  | [Playhead](#25-playhead)                     | `timeline-playhead`             | The red vertical line: the time the court is showing.                                                                   |
| 26  | [Timeline scrollbar](#26-timeline-scrollbar) | `TimelineScrollbar`             | The one horizontal scrollbar for the whole time axis.                                                                   |

## The court

![Figure 3: the court at the first step](assets/plays-editor/figure-3-court.png)

_Figure 3. The court, with the playhead on the first step so that the caption shows._

| #   | Term                               | Code                    | What it is                                                                                                                                                  |
| --- | ---------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 27  | [Offense token](#27-offense-token) | `token`, `offense`      | A blue disc with the number of the player. In edit mode it is dragged to place a keyframe.                                                                  |
| 28  | [Defense token](#28-defense-token) | `token`, `defense`      | A red diamond with the number of the player.                                                                                                                |
| 29  | [Ball](#29-ball)                   | `ball-token`            | The orange dot. Held by a player, it sits on the edge of their token; free, it sits on its own. A play can hold several: each then shows its number inside. |
| 30  | [Move path](#30-move-path)         | `player-path`           | A plain line with an arrow: a player runs from one keyframe to the next.                                                                                    |
| 31  | [Dribble path](#31-dribble-path)   | `player-path` (dribble) | A wavy line: the player moves while holding the ball.                                                                                                       |
| 32  | [Ball path](#32-ball-path)         | `ball-path`             | An orange line: a ball in flight. Dotted for a pass, continuous for a shot.                                                                                 |
| 33  | [Screen mark](#33-screen-mark)     | `screen-mark`           | The thick bar next to a token: a player blocks for another. The twin of the screen bar of the timeline (24).                                                |
| 34  | [Step caption](#34-step-caption)   | `StepCaption`           | The name of the current step, over the top left of the court. Empty before the first step and after its display window.                                     |
| 40  | [Path display](#40-path-display)   | `CourtDisplayControls`  | The route button at the bottom right of the court: which paths are drawn (the current movement, all, none). Remembered between visits.                      |
| 41  | [Handles](#41-handles)             | `handle-layer`          | In edit mode, the control points of the selected player's curves, shown by the curve button next to the path display and dragged to reshape.                |

## The variants

![Figure 4: the variant list](assets/plays-editor/figure-4-variants.png)

_Figure 4. The variant list, opened from the Variants button (5)._

| #   | Term                                         | Code               | What it is                                                                                     |
| --- | -------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------- |
| 35  | [Variant list](#35-variant-list)             | `BranchTree`       | The panel that shows the tree of variants and switches the one the court shows.                |
| 36  | [Base](#36-base)                             | root `Branch`      | The main play, from which every variant starts. It cannot be deleted.                          |
| 37  | [Variant](#37-variant)                       | child `Branch`     | An alternative that follows the base up to a step, then goes another way. It has its own name. |
| 38  | [Fork](#38-fork)                             | `forkBranch`       | Creates a variant from the step being watched.                                                 |
| 39  | [Delete](#39-delete)                         | `removeBranch`     | Deletes a variant, after a confirmation.                                                       |
| 42  | [Variant breadcrumb](#42-variant-breadcrumb) | `BranchBreadcrumb` | The path from the base to the variant on screen, beside the Variants button.                   |

## Entries

### 1. Drawing

The whole editor, in the drawing section of a play's form. The form also has the title and the publication settings, which are not part of the drawing. What is saved is the drawing as one document, posted with the form. Not to be confused with the **play**, which is the item in the library (the drawing plus its title, its state, its scope and its audience).

### 2. Mode

Play mode shows the court and the transport, as the public site does. Edit mode adds the timeline, the tools and the editing layer on the court. Shortcut: Alt+Shift+E.

### 3. New drawing

Opens the same dialog as the creation of a play: the court (FIBA, whole or half) and the starting lineup (empty, without even the ball, 3 against 3 or 5 against 5). It replaces the drawing and **all its variants**, and keeps the name of the play.

### 4. Clear

Removes the players with their movement, the steps, the screens and every variant. It keeps the court and its extent, the duration floor, and the name and identity of the play, so the next save still overwrites the stored play. It asks first.

### 5. Variants

Opens the [variant list](#35-variant-list).

### 6. Transport

Four controls in a row: the [add menu](#11-add-menu) (edit mode only), previous step, play / pause and next step. The scrubber is on the same row. In play mode the row shows the time in seconds on the right.

### 7. Timeline

The editing surface for time: the transport row, the step ruler and one row per entity, over one shared grid. They scroll together. Whole seconds are drawn stronger than the cells between them.

### 8. Court

What the viewer sees. In edit mode a transparent layer over it lets the coach drag the tokens and the balls.

### 9. Issues

A button with a warning icon and the count, shown only while the drawing has a problem (so figure 1, which draws a clean sample, has no mark 9). It reports and never blocks: a drawing with issues can be saved as a draft, but not published.

### 10. Zoom

Zooms the time axis out and in. It changes nothing in the play.

### 11. Add menu

The "+" button at the start of the transport. Its menu adds a step (at the time the scrubber is on), an attacker or a defender.

### 12. Scrubber

The thin track with a circle. The circle is its handle; the ticks on it are the step marks. Not to be confused with the playhead (25), which is the red line it drives.

### 13. Step mark

A small tick on the scrubber, one per distinct step time. Steps that share a time give one mark.

### 14. Step ruler

The row above the players. Steps are created from the add menu and edited here: click one to rename it, drag it to retime it, drag its handles to change when its name shows, use the cross to remove it.

### 15. Step

A named moment of the play ("Double high screen", "Entry pass"). A step has a start time and, optionally, a display duration. The part of the bar that shows the name is its **step label**; its two handles set the start and the duration of the label. A step does not move anything: it names, it is a snapping point for the scrubber, and it is where a variant can fork.

### 16. Row

One row per ball and per player. By default the balls come first, then the attackers, then the defenders, but a ball row can be dragged between players like any other row (see the [row drag handle](#17-row-drag-handle)). Each row has its name (« Ballon », « Ballon 2 »… for a ball), the visibility toggle and the row menu; a player's row also has its token badge. A selected keyframe, player or ball selects its row, and the reverse.

### 17. Row drag handle

Six dots at the left of a row, on a ball's as on a player's. The order of the rows is stored on the play as the row order: it only orders the display, the roster of the players keeps its own order.

### 18. Visibility toggle

Hides or shows one entity on the court. Only changes what is drawn while editing, to read a crowded court. It is not saved and does not change the play.

### 19. Row menu

Rename the player or the ball (the name is the coach's own, "Pivot", and is optional: a player's row falls back to the side and the number, a ball's to « Ballon » and its number) and remove it, after a confirmation. Removing a ball also removes its track from every variant.

### 20. Keyframe

A keyframe says where the entity is at one time: on a player's row it is a place on the court, on a ball row it says that the ball is held by a player or free. Between two keyframes the player moves along a curve. Drag a keyframe to retime it; select it to see the player on the court. The interface calls it a "position".

### 21. Possession

A ball is held by the same player between several keyframes: one bar on that ball's row, named after them. Like the flight and the dribble, it is derived from the keyframes of the ball: to change it, change those keyframes. A player holds at most one ball at a time, so two possession bars never name the same player over the same time.

### 22. Flight

A ball goes from one holder to the next player (a pass), or to the basket (a shot). A flight is the span between a keyframe where the ball is held and the next one where it is free or held by someone else. Derived from that ball's keyframes. Dropping a ball on a player writes their hold with a short lead before the next change, so a pass starts half a second before the receiver's turn rather than across the whole gap.

### 23. Dribble

The player moves while holding a ball, whichever one. Derived from the ball's keyframes, like the possession and the flight; the only things stored are the keyframes.

### 24. Screen bar

A screen is stored on the branch, not on a player's track: a screener, a beneficiary, a start and a duration. It is drawn on the screener's row. Its handles set the start and the end; the cross removes it. To place one, select a player and use the action that appears.

### 25. Playhead

The red vertical line across every row. Its time is the time shown on the court. Move it with the scrubber, the step buttons or the keyboard (Space plays and pauses).

### 26. Timeline scrollbar

The real scrollbar of the browser. It scrolls the grid, the ruler, the scrubber and all the rows together.

### 27. Offense token

"Token" is the word for a player on the court. The disc is the attacker, numbered 1 to 5 on its own side.

### 28. Defense token

The diamond is the defender. Both sides are numbered on their own, so both teams have a "2": the shape tells them apart.

### 29. Ball

Drawn larger than a real ball so that it can be seen and grabbed. Dropping it on a token in edit mode attaches it: the player then holds it until a pass, a shot or another drop. A play can have up to twelve, added one at a time from the add menu (« Ajouter un ballon »). As soon as there are two, every ball shows its number inside it (the first is « 1 ») and is drawn a little larger to hold it; a play with one ball has no number, so it looks as it always did. A player already holding another ball refuses the drop (« Ce joueur tient déjà un ballon. »).

### 30. Move path

The path between two keyframes, drawn in the colour of the team. The arrow shows the direction.

### 31. Dribble path

Same path as a move path, wavy, while the ball is held and the player moves. It mirrors the dribble bar (23), whichever ball is held.

### 32. Ball path

The path of the flight (22), orange, one per ball. A pass, which a player catches, is dotted; a shot, which ends on the floor or the basket, is a continuous line. A ball held by a player has no ball path: it moves with them.

### 33. Screen mark

The mark drawn on the court while the screen is active (the window set by the screen bar, 24). Two names for one thing: **bar** on the timeline, **mark** on the court.

### 34. Step caption

Shows the name of the step the playhead is in. It appears in play mode too, on the public site. Written by `StepCaption` straight into the page, not through React state.

### 40. Path display

A button at the bottom right of the court, in the editor and on the public site, opens three choices, in this order: **Tous les tracés**; **Tracés en cours** (the default), which draws, for each player and each ball, only the movement it is making (from one keyframe to the next), a movement staying drawn after it ends, until the next one starts; and **Aucun tracé**. Tokens and the step caption stay in every choice. The choice is remembered by the browser.

### 41. Handles

In edit mode, the curve button next to the path display shows the handles of the selected player: for each move, a line from a keyframe to a small dot, which is a control point of the curve. A handle is drawn where the curve really bends, whether it was set by hand or worked out by the editor. Dragging a dot reshapes the curve and nothing else: the keyframes stay where they are. The keyframe stays smooth: the other handle turns with the one moved, on the line through the keyframe, and keeps its own length, so the path leaves the way it arrived. Holding Shift moves the handle alone and makes a corner. A double click on a dot gives the editor's own handle back. A handle of a keyframe a variant inherits from its parent is faded and cannot be moved. The button is off when no path is drawn (40).

### 35. Variant list

A panel with the base and every variant under its parent, with the buttons that fork and delete. Clicking a name switches the variant shown on the court and on the timeline, and puts the playhead at the step the variant forks from (0 for the base); a variant shows the moves of its parents up to its fork, and they are locked.

### 36. Base

The root branch. It has no delete button.

### 37. Variant

A child branch. Created by a fork at a step; it starts from that step's time and holds only what changes after it.

### 38. Fork

An icon button (the `Split` icon of lucide) on every line of the list: on the base it forks the base, on a variant it forks that variant. It stays visible but disabled when the branch has no step to fork from, and a tooltip says why.

### 39. Delete

An icon button (the trash) on every line, after a confirmation. Deleting a variant also deletes the variants forked from it. On the base it stays visible but disabled, and a tooltip says it cannot be deleted.

### 42. Variant breadcrumb

The path from the base to the variant on the court, on the row of the Variants button (5): "Base › Variant › Sub-variant". Clicking a name moves the playhead to where that variant departs from its parent (the time of its fork step, 0 for the base) on the timeline of the variant on screen. It does not switch variant: that is the variant list's job (35).

## Words that are easy to confuse

| Say                                | Not                             | Because                                                                                                                                   |
| ---------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Play**                           | "drawing"                       | The item in the library and on the site. The drawing is only its content, the section of the form.                                        |
| **Keyframe**                       | "point", "position"             | One name per thing. The interface label "position" is the same object; say keyframe in code, tickets and docs.                            |
| **Step** and **step label**        | "mark"                          | A step is the moment, its label is the bar that shows its name. A **step mark** is the tick on the scrubber: three different things.      |
| **Scrubber** and **playhead**      | one word for both               | The scrubber is the control, the playhead is the red line it moves. One time, two objects.                                                |
| **Variant**                        | "branch" in a talk about the UI | _Branch_ is the code name. The first one is the **base** (the root branch), never "main variant".                                         |
| **Screen bar** and **screen mark** | "screen" alone                  | "Screen" names two things: the bar on the timeline and the mark on the court. Say which.                                                  |
| **Token**                          | "player"                        | A **player** is the person in the data (number, name). The token is its drawing on the court, and a **row** on the timeline is its track. |
| **Flight**                         | "pass"                          | A flight is the span; "pass" and "shot" are only its labels.                                                                              |
| **Possession** and **dribble**     | "held ball"                     | A ball is held during the whole possession; the dribble is the part of it where the holder moves.                                         |

## Keeping the figures true

The figures are screenshots of the real editor with numbered marks drawn on top. When the editor changes, a figure goes out of date silently, so run `make plays-figures` whenever a screen of the editor is changed (start the app with `make dev` and seed it with `make db-seed` first), and look at the result. The script is `apps/pwa/scripts/glossary-figures.ts`: it finds each mark by its test id or its label, so it fails when one of them is renamed. It captures figures 1 to 3; figure 4 (the variant list) is still captured by hand.
