# Plan 019 — Toast feedback

Status: done

Source: the request to show the feedback of saves and other actions in a toast, coloured by the status of the result, instead of a block in the page. The inventory of the `Alert` usages is in the section below.

## Goal

When an action finishes, the person sees a toast in a corner of the screen:

- **green** (`success`) when the action worked,
- **red** (`destructive`) when it failed,
- it disappears by itself (a failure stays longer), can be closed, and is announced to screen readers through the polite live region of the toaster.

The block in the page disappears for these messages. The wording of the messages does not change.

## Inventory of the `Alert` usages

`apps/pwa/app/components/ui/alert.tsx`. No toast library is installed today.

| Group                                               | Usages                                                                                                                                                     | Decision             |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| A. Action results `{ ok, message }`                 | `pages-screen`, `page-form`, `menu-editor`, `media-screen`, `invitations-screen`, `scopes-screen`, `block-types-screen`, `site-header-screen`, `user-page` | Toast                |
| B. Client form feedback                             | `account-forms` (`FormFeedback`, used by 3 forms)                                                                                                          | Toast                |
| C. One-off confirmations from the URL or the loader | `users-list` (`deleted`), `account-page` (`emailConfirmed`), `auth.connexion` (`passwordChanged`), `page-form` (`notice`)                                  | Toast                |
| D. Validation errors                                | `menu-editor` (« Corrigez les éléments… »), `layout-editor` (`layoutErrorMessage`)                                                                         | Toast, see decisions |
| E. Errors in the authentication cards               | `login-form` (`FormError`, 5 uses), `reset-password-forms` (2), `accept-invitation` (1)                                                                    | Stay in the card     |
| F. Messages that are content                        | login code sent, reset email sent, invalid reset link, invalid invitation, draft banner of `page-view`                                                     | Stay as they are     |
| G. Error inside a dialog                            | `scopes-screen` (create dialog)                                                                                                                            | Stay in the dialog   |

## Out of scope

- Any change to the messages returned by the actions, or to `packages/core`.
- The `AlertDialog` confirmations (they are not feedback).
- Notifications that are not the result of an action (push, polling, background jobs).
- A history or a stack of past notifications.

## Global constraints

Every section below carries these requirements.

- The toast is written once (a shared component and a shared hook). No screen formats a toast by hand.
- User-facing text is French (the close button label, for example « Fermer la notification »). Code, comments and commits are in English.
- The colours come from the tokens that `Alert` already uses (`success-text`, `destructive`, `info-text`, `warning-text`), so light and dark themes keep working.
- A message is shown once per result: a re-render, a revalidation or a back navigation must not show it again.
- Each top-level section below is one commit. The plan file is committed first as `docs: add plan 019 — Toast feedback`, on the branch `feat/019-toast-feedback` cut from `main`.

## Decisions taken in this plan

- **Library: `sonner`, through the shadcn `sonner` component.** The project already uses shadcn components (see the `select` commit), and `sonner` gives the queue, the timers, the stacking, `role` handling and `richColors` for status colours. A Radix toast would mean writing the queue and the viewport ourselves. The shadcn wrapper is restyled with the tokens above and a `ThemeProvider`-free theme (the app has no theme switch to wire).
- **One mount point.** `<Toaster />` goes in `app/root.tsx`, so that the admin, the public site and the authentication pages share it.
- **One hook for action results: `useActionToast(result)`.** It takes the `{ ok, message }` an action returns (and `undefined` before any submit) and calls `toast.success` or `toast.error` in an effect. It keys on the identity of the `actionData` object, so a revalidation that keeps the same object does not repeat the toast. Screens keep reading `actionData` as they do today and drop the `<Alert>` block.
- **One helper for messages that arrive by the URL.** `users-list`, `account-page` and `auth.connexion` receive a flag from the loader. A small `useFlashToast(flag, message)` shows it once and removes the search parameter (`replace: true`) so a reload does not show it again. Where the flag is not in the URL (`notice` of `page-form`), the hook is called with the prop.
- **Durations.** Success: 4 seconds. Failure: 8 seconds, and it stays while the pointer is over it. Both can be closed.
- **Validation errors (group D).**
  - `menu-editor`: the toast says « Corrigez les éléments signalés avant d’enregistrer le menu. » when the person tries to save with problems. The rows already carry their own error text, so nothing is lost when the toast disappears.
  - `layout-editor`: the message above the editor is removed, with its `errorCode` and `errorReason` props. The page action already answers the same sentence as `result.message`, which is a toast, so a second one would say it twice. The `layoutError` field of the answer stays and is recorded in the backlog.
- **Authentication cards stay inline (group E).** The error is next to the field to correct, the person is not signed in yet and may not look at a corner of the screen. They keep `Alert`.
- **Group F and G keep `Alert`.** They explain the next step or are tied to a dialog. `Alert` stays in the design system for them.
- **The `success` variant of `Alert` is kept.** It is no longer used by the group A screens, but group F may use it later.

## 1. Add the toaster

Commit: `feat: add the toast component and mount it in the root layout`

- Add `sonner` to `apps/pwa` and generate `app/components/ui/sonner.tsx` with the shadcn registry (as done for `select`).
- Style it: success in `success-text`, error in `destructive`, info and warning with their tokens, same radius and border as `Alert`.
- Mount `<Toaster />` in `app/root.tsx`, bottom right, with the close button and the French label. `sonner` already stretches it to the width of the screen on small screens.
- Add a Storybook story with the four statuses, next to the `button` and `badge` stories.
- Tests: the component renders a toast with the right role and the close button label.

## 2. Add the hooks

Commit: `feat: add useActionToast and useFlashToast`

- `app/hooks/use-action-toast.ts`: `useActionToast(result)` as decided above.
- `app/hooks/use-flash-toast.ts`: `useFlashToast(active, message, { clear })`.
- Tests, with the `sonner` `toast` mocked: shows a success, shows a failure, shows nothing without a result, does not repeat for the same result object, shows again for a new result object with the same message (a second save), and the flash hook removes the search parameter.

## 3. Move the action results (groups A and B)

Commit: `feat: show the result of an action in a toast`

One screen after another, in this order: `pages-screen`, `page-form`, `menu-editor`, `media-screen`, `invitations-screen`, `scopes-screen`, `block-types-screen`, `site-header-screen`, `user-page`, then `account-forms`.

- Replace the `<Alert>` block by `useActionToast(result)`.
- `account-forms`: `FormFeedback` becomes the hook call. The forms keep their `feedback` state, set by the client calls.
- `scopes-screen`: the creation failure stays in the dialog (group G). The toast is skipped when `createOpen && createFailed`, as the block is today, so the error is not told twice.
- Update each screen test: `getByRole('status')` and `getByRole('alert')` assertions on the message become assertions on the toast (the `Toaster` is rendered in the test helper, or the `toast` call is asserted when the screen test does not render it).
- `test/setup.ts` mounts the `Toaster` before every test, and `test/toast.ts` gives `findToast`, `getToast`, `getToasts` and `findToastWith`, so screen tests keep reading what the person reads. A toast carries its status in `data-type`.

## 4. Move the one-off confirmations (group C)

Commit: `feat: show the confirmations that come from the URL in a toast`

- `users-list` (`deleted`), `account-page` (`emailConfirmed`), `auth.connexion` (`passwordChanged`): `useFlashToast`, which removes the parameter.
- `page-form` `notice`: the hook with the prop.
- Tests: the toast appears once, the parameter is removed, a reload shows nothing.

## 5. Move the validation errors (group D)

Commit: `feat: show the menu and layout errors in a toast`

- `menu-editor`: the error toast is fired by the submit handler, once per attempt. The `attempted` state is removed: the rows showed their own errors without it.
- `layout-editor`: error toast with `layoutErrorMessage(errorCode, errorReason)`.
- Tests for both.

## 6. Documentation and backlog

Commit: `docs: document the toast feedback`

- A short « Feedback » rule in `CLAUDE.md` under « UI (PWA) »: results of actions go in a toast through `useActionToast`; errors of an authentication card, a message that explains the next step and an error inside a dialog stay inline with `Alert`.
- The « Feedback » rule in `documentation/kickoff.md` if the UI conventions are described there.
- Update `documentation/plans/index.md` (done with the plan commit) and set the status to done at the end.

## Differences found while building

- `sonner` gives its toasts no `role`: the whole toaster is one `aria-live="polite"` region, so a failure is announced politely, not as an alert. Tests read the status in `data-type` instead of the role.
- The hooks live in `app/hooks` (the `hooks` alias of `components.json`), not in `app/lib`.
- The mount of the `Toaster` is global in the test setup, so no screen test needs a wrapper.

## Backlog items touched

- _The delete confirmation stays open after a refused delete. The error alert is behind the open dialog_ (`media-screen.tsx`). The toast is shown above a dialog, so the person sees the failure. The dialog still stays open, which is a separate behaviour: the item stays in the backlog, with its text updated to say that the error is now visible, unless the fix is made here.

## Risks

- **Double announcement.** `sonner` sets its own live region. The tests and a manual pass with a screen reader check that a message is read once.
- **Toast lost on navigation.** An action that redirects (for example creating a page) loses a toast fired before the redirect. Those screens read the result after the redirect (flash parameter, group C) and no result toast is fired for them.
- **Tests that read the page.** Many tests look for `role="status"` in the page. Section 3 changes them in the same commit as the screen, so no commit leaves a failing test.

## Verification

- `pnpm lint`, `pnpm test` and the Storybook build pass.
- By hand, on each admin screen: a success shows a green toast, a failure a red one, a second save shows a second toast, a reload shows none.
- Light and dark colours are readable (contrast of the text on the toast).
