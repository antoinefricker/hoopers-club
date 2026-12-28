# HoopersClub

CMS for a basketball club's website: pages, posts, menus, media, a layout block editor and an administration area. Invite-only accounts, French-only product.

The source of truth for the stack, architecture, access model and module specifications is `documentation/kickoff.md`. Read it before starting non-trivial work. Implementation plans live in `documentation/plans/`.

## Communication

- Write all documents and written deliverables in English: documentation, plans, commit messages, PR descriptions and code comments.

## Before coding

- Always ask the user whether a plan is required before starting non-trivial work.
- When a plan is requested, write it to `documentation/plans/<index>-<topic>-<MM-YYYY>.md` so the user can review it.
- Update `documentation/plans/index.md` to list the new plan file.

## Follow-ups

- When a problem, risk or improvement comes up that is out of scope for the current task (found in a review, a test, a log, or while reading code), do not drop it and do not fix it in the same change. Record it in `documentation/backlog.md` in the same commit or PR, and mention it in your answer.
- Each backlog item says what is wrong, what a person using the software gets (impact: High, Medium or Low), where it is (file or plan) and where it came from (plan, review or bug). Keep the item short enough to be understood months later without this conversation.
- If the item belongs to an existing roadmap plan (for example deployment or hardening), add one sentence to that plan's entry in `documentation/roadmap.md` too, so it is not forgotten when the plan is written.
- Fix at once, and do not add to the backlog, anything that breaks the current task or makes its tests fail. The backlog is for what can wait, not for what was skipped.
- When a plan is implemented, read the backlog first and say which items it touches.
- When a backlog item is resolved, delete it from `documentation/backlog.md` in the same commit that resolves it, and name it in the commit message. The backlog only lists what is still open: no "done" or "fixed" status, no strikethrough. The git history is the record. Never delete an item that is not resolved, and delete the roadmap sentence that came with it if the plan has absorbed it.
- Do not create a new file for a single follow-up. A follow-up that needs more than a small change becomes a plan in `documentation/plans/`, and leaves the backlog once the plan is written, with a reference to the plan in its commit message.

## Commits

- Use conventional commits (e.g. `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
- Do not add co-author lines to commits.
- Always propose the commit message and wait for user approval before committing.
- When implementing a plan from `documentation/plans/`, split the work into one commit per top-level section of the plan (e.g. a separate commit for the domain module change, its tests, the route loader/action, the route view, etc.) rather than bundling everything into one commit.
- Commit the plan file (and the `index.md` entry) as `docs: add plan NNN — Title` BEFORE the implementation commits, so the plan is visible to anyone bisecting the branch.

## Branches

- When a plan is being implemented, start with a feature branch cut from `main` before writing any file. Never implement a plan directly on `main`.
- Name it `<type>/<plan-index>-<topic>`, using the conventional commit type and the plan's index and topic (e.g. `feat/001-monorepo-scaffold`), and tell the user the name when creating it.
- The plan commit (`docs: add plan NNN — Title`) is the first commit on that branch, followed by one commit per plan section.

## Code quality

- Always run linter and prettier after editing a file.
- Always run `pnpm lint` before committing to catch unused imports and other issues.

## Makefile

- The Makefile is the single go-to entry point for everyday tasks (setup, run, test, database, build). Prefer `make <target>` over remembering `pnpm`, `turbo` or `docker compose` commands. The target list is in the "Developer entry point (Makefile)" section of `documentation/kickoff.md`.
- Running `make` with no argument runs `make help`. Every target has a `## description` comment so that `make help` lists it.
- Targets stay thin: they call `pnpm` scripts, `turbo` or `docker compose` and hold no business logic.
- When creating or editing a Makefile target, always update the Makefile documentation in `README.md` in the same commit.

## Pull requests

- Do not create a PR unless the user explicitly asks for it.
- Before creating a PR whose diff touches the « Système de jeu » form or editor UI (`apps/pwa/app/features/plays/play-form.tsx` or `apps/pwa/app/features/plays/editor/`), run `make plays-figures` (app running with `make dev`, demo content seeded), check the recaptured figures and commit them. A hook (`.claude/hooks/check-plays-figures.sh`) blocks `gh pr create` while the figures are older than the last change to those paths.
- Do not add Claude co-authoring or attribution in the PR description.
- Write the PR title as a conventional commit (e.g. `feat: drag and drop menu items`), in English.
- Use `.github/pull_request_template.md` as the structure of the PR body and fill in every section.
- When creating a PR, generate a summary section and a test plan section formatted as a todo checklist. Leave all test plan items unchecked.
- Before writing the PR body, run the test suite and record the current test instrumentation in the summary: total tests passing (e.g. `308 passing`) and how many tests this PR adds, so reviewers can see how coverage moved.

## Language (PWA)

- The product is French only: the interface (public site and admin) and the content are in French. There is no i18n library and there are no translation files.
- Write user-facing strings directly in French in the code (JSX text and props such as `label`, `placeholder`, `description`, `title`, `aria-label`).
- Code, identifiers and code comments stay in English.
- Set `<html lang="fr">` and use `Intl` with the `fr-FR` locale for dates and numbers.
- Use a global date format defined as `DD/MM/YYYY`.

## UI (PWA)

- List screens (tables of the administration):
  - The "Visible par" (audience) and "Périmètre" (scope) columns are 180px wide.
  - Their cells are plain text, as in the pages list: the role label (`ROLE_LABELS`) and the name of the scope. A public audience and a missing scope leave the cell empty: never « Public », « Aucun périmètre » or a badge. A value taken from a parent is shown with `Inheritable` (pages).
  - The width is set on the header and on the cells: `w-[180px] min-w-[180px] max-w-[180px]`.
  - The « État » cell is the shared `PublicationBadge` (`apps/pwa/app/features/pages/publication-badge.tsx`): compact (icon only, label for screen readers) when the item is published, full for any other state. An item that has publication dates shows them in a tooltip (`publicationWindow`).
  - The actions column has no visible header label and takes the minimum width: its header and cells are `w-px` and the buttons stay on one line. Keep an `sr-only` "Actions" label in the header for screen readers.
  - A numeric column (a counter) is 90px wide, set on its header (`w-[90px] min-w-[90px] max-w-[90px]`), so that the text columns get the rest of the table.
  - The search field of a list has no validation: no search button. Its label is visible only when the field is shown next to other fields that have a label (filters, for example), so that the row is aligned; alone, it has no visible label. It always keeps an `aria-label` for screen readers.
  - Use the shared `SearchInput` component (`apps/pwa/app/components/search-input.tsx`). It sends its form by itself once the typing stops: after 500ms from 3 letters, after 1000ms before that. Enter still sends it at once.
- Date fields:
  - A date or date-time field (`type="date"`, `datetime-local`, `time`) is 180px wide, on every screen. The shared `Input` (`apps/pwa/app/components/ui/input.tsx`) sets it from its `type`, so use `Input` and do not set another width on the field.
- Save buttons:
  - Every button that saves what the person edited (« Enregistrer », « Enregistrer les rôles », « Enregistrer le mot de passe »…) is in the brand color: `<Button variant="accent">`, which is `bg-brand text-brand-foreground`. Do not leave it in the default variant, and do not write the brand classes by hand.
  - Where it sits depends on what holds the form:
    - In a `Callout` (a form that is one block of a screen: « Mes informations » of the account, the header of the site, the profile of a user): the button is at the bottom of the callout, aligned to the right (`justify-self-end` in a grid, or a `flex justify-end` wrapper).
    - On the page itself (a form that takes the whole screen: pages, articles, plays, menus): the button is the shared `FloatingSaveButton` (`apps/pwa/app/components/floating-save-button.tsx`), floating at the bottom right of the display area of the administration, as in the page edit form. It sticks inside the form, so it stays in the content column, never under the menu. Do not write another floating or bottom-of-page save button.
    - In a dialog the button is in the footer, on the right, next to « Annuler » (`outline`). On a card of the authentication screens or in a small inline form (the step label of a play), the button stays next to its field.
  - The button that opens a dialog or a form (« Ajouter… », « Téléverser… ») is the accent variant too, as before; a delete button follows the « Delete confirmation modals » rule. Buttons that do something other than save (« Envoyer la demande », « Changer de mot de passe », a duplicate or resend icon) keep their own variant and place.
- Edit pages (a form or a detail screen on its own page, reached from a list: `page-form.tsx`, `post-form.tsx`, `user-page.tsx`):
  - The way back to the list is the shared `BackButton` (`apps/pwa/app/components/back-button.tsx`): a large outline icon button with a left chevron, placed before the title, in one row with it. Its `aria-label` and `title` are « Retour à la liste ». Do not write a text link (« ← Tous les … », « Retour à la liste ») for it.
  - The other actions of the screen stay on the right of the same row: the link to the public item (« Voir la page »), then the delete icon button.
  - Deleting is the shared `DeleteItemButton` (`apps/pwa/app/components/delete-item-button.tsx`): a destructive icon button (trash) at the top right, after « Voir la page ». It asks first in a delete confirmation modal (see « Delete confirmation modals »), then posts `intent=delete` to the route, which answers with a redirect to the list (`?deleted=1`, read there with `useFlashToast`). Do not put a text delete button at the bottom of the form. When the item cannot be deleted yet (a page with sub-pages), the button stays visible but disabled, with a tooltip that says why; when the person has no right to delete, it is not shown.
  - It is not for the public site (« Retour au blog » stays a text link), nor for a screen that is not reached from a list (menus, banner, account).
- Content edit forms (pages and posts): keep `page-form.tsx` and `post-form.tsx` (`apps/pwa/app/features/`) in line. A change to the layout of one is made to the other in the same change, and so is its test.
  - The three settings panels are tabs inside one `Callout`: the content itself (« Page » or « Article »), « Publication et accès » and « Référencement et partage ». The « Contenu » layout editor and the save button stay below the tabs.
  - The « Publication et accès » tab carries the compact `PublicationBadge` (`apps/pwa/app/features/pages/publication-badge.tsx`) after its label, with the state as saved (`publicationState` computed by the route loader; a new item is a draft). A post uses the masculine labels.
  - In an end-to-end test, open the tab before touching its fields: `openTab(page, 'Publication et accès')` from `apps/pwa/e2e/support/cms-pages.ts`. The title of a row of the pages list is the link `a.font-medium`.
  - A form that edits an existing item opens with every tab closed; a new item opens on the first tab, which holds the required fields.
  - Hidden panels stay mounted (`forceMount`, hidden by `data-[state=inactive]:hidden`), so all their fields are posted. A field the browser refuses opens its tab.
  - In « Publication et accès », the first row is the status (2/12), then the scope (3/12, from the 7th column) and « Visible par » (3/12), on a 12-column grid. The second row is the start and end dates (2/12 each). The notice for someone who cannot publish stays below the dates.
- Delete confirmation modals (every `AlertDialog` that deletes something):
  - The delete button of the modal is in the light « error » color: the `destructive` variant of `Button`, which is the pale red tint (`bg-destructive/10`), never the solid red and never the primary color.
  - Write it as `<AlertDialogAction type="submit" variant="destructive">`, so it looks the same everywhere. Do not wrap a `Button` in `AlertDialogAction asChild`: `AlertDialogAction` already renders a `Button` with the default variant, and the inner variant does not win.
  - The button that opens the modal (the trash icon of an edit page, the row button of a list) is the same light red.
- Pagination of a list:
  - Use the shared `Pagination` component (`apps/pwa/app/components/pagination.tsx`), not a custom one.
  - In a dialog the page is not in the address: give `Pagination` an `onPageChange` instead of `hrefFor`, and keep the page in the state of the dialog.
  - The page is the `page` search parameter, counted from 1 and left out for the first page. Anything that is not a positive integer means the first page. Keep the search and the filters in the address of each page.
  - The page size is set by the query in `packages/core` (20 by default, 24 for images), never in the screen. The loader passes `page` and returns `page`, `pageSize` and `total` to the screen.
- Help text (the introduction of a screen):
  - What a screen is for, and how what it manages works, goes in a help dialog opened by a help button. Do not write it as a paragraph under the title.
  - Use the shared `HelpDialog` component (`apps/pwa/app/components/help-dialog.tsx`), not a custom dialog. It gives the « ? » button (`title="Aide"`), the title, the text and a « Fermer » button.
  - Place the button in the header row of the screen, on the right of the title and before the primary actions (see `redirects-screen.tsx` and `menus-screen.tsx`).
  - The `label` of the button is « Aide sur … » followed by the subject (« Aide sur les menus »). The `title` of the dialog names the subject (« Les menus »).
  - The text is one short paragraph in plain French: what the thing is and when it shows or changes. It is never the only place that says something needed to finish a task.
  - Keep an inline text, and not a help dialog, for what the person must read now: the state of the page (draft), the next step after an action, an error, and a hint tied to one field.
  - In a test, open the dialog with the button by its name, check the text, and close it with « Fermer ».
- Feedback (toasts and inline alerts):
  - What a toast is for: it tells the result of something the person just did (saved, created, deleted, refused). The `Toaster` (`apps/pwa/app/components/ui/sonner.tsx`, built on `sonner`) is mounted once in `app/root.tsx`. Never mount another one.
  - Status colours: green (`success`) when the action worked, red (`error`) when it failed. Use `info` and `warning` only for what is neither, and never to say a result.
  - The result of an action returned by a route (`{ ok, message }`): call `useActionToast(result)` (`app/hooks/use-action-toast.ts`) in the screen. Do not write an `Alert` block for it. A client call (for example `authClient`) keeps its `{ ok, message }` in state and passes that state to the same hook.
  - A confirmation carried by the address after a redirect (`?deleted=1`): call `useFlashToast(message, param)` (`app/hooks/use-flash-toast.ts`). It shows the toast once and removes the parameter, so that a reload shows nothing.
  - Call `toast.success` or `toast.error` directly only from an event handler that is not an action result, for example a form that refuses to submit (`menu-editor`). Never call it during render.
  - Durations come from `TOAST_DURATION` (success 4 seconds, error 8 seconds). Do not set another one.
  - Messages are written in French, as a full sentence that says what happened (« La page a été enregistrée. »), never a bare « OK » or a technical error. The message of an action is the same for the toast and for any other reader.
  - Keep an inline `Alert` when the message is content and not the result of an action: an error in an authentication card, a message that explains the next step (code sent, link invalid), a banner about the state of a page (draft), and an error inside a dialog. In a dialog the page behind cannot be read, so the failure is told in the dialog and not in a toast.
  - A toast is not announced as an alert (`sonner` has one polite live region). If a failure must stop the person, say it inline.
  - In a test, read a toast with `findToast()` or `findToastWith(text)` from `apps/pwa/test/toast.ts`, and check its status with the `data-type` attribute (`success` or `error`). The test setup mounts the `Toaster`, so no screen test needs a wrapper.

## Architecture rules

- There is no separate API. Route loaders and actions in `apps/pwa` stay thin: they parse input, check access, call the domain modules in `packages/core` and return the result.
- Modules in `packages/core` (`queries.server.ts`, `mutations.server.ts`) never touch `Request` or `Response`, and never import from `apps/*`. The worker calls the same modules.
- Access is based on fixed ranked roles (`admin` > `manager` > `editor` > `user` > `public`) and named scopes. Roles and scopes stay in our own tables; the authentication library only handles identity and sessions. See "Access module" in `documentation/kickoff.md` before touching permissions.

- Role assignments are always listed in the same order, wherever they are shown: the highest role first (`admin` > `manager` > `editor` > `member`, by `roleRank`). Between assignments of the same role, the global one comes before the scoped ones, which follow by scope label. A global assignment is never placed above a higher role just because it is global. Sort in `packages/core` (see `getUser`), not in the screen.

## Documentation

### Database

When creating or editing a migration or any database schema change:

- **Update `documentation/database-diagram.mermaid`** at the project root to reflect the new or modified tables, columns, and relationships.
- **Display the updated diagram** to the user so they can review it visually.
