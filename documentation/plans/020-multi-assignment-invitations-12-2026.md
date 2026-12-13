# Plan 020 — Role/scope pairs: several assignments on an invitation, and one pair on the user page

Status: implemented, waiting for review of the pull request

Source: `documentation/kickoff.md` (Access module: "an invitation sent by email fixes the invitee's role (one role, with an optional scope; more can be given afterwards)") and plans 003 (Access module) and 004 (Member role), whose single-assignment invitation this plan replaces.

## Goal

Let a person who creates an invitation give it several `{role, scope}` assignments, for example `editor` on `equipe-jeunes` and `member` on `partenaires`. Accepting the invitation creates all of them. Today an invitation carries at most one assignment and the rest has to be added by hand once the account exists.

The form that gives a role to an existing user uses the same two selects, so that people meet one way of choosing an assignment everywhere.

A pending invitation can also have its assignments edited, so that a mistake does not force a revoke and a new invitation.

## Out of scope

- Changing the email address of a pending invitation: revoke and invite again.
- Any change to the roles, the scopes or the rights of the Access module.
- Giving several roles at once to an existing user: the user page still assigns one pair per submit, and `assignRole` keeps its signature.

## Decisions taken in this plan

- **Own table.** The `role` and `scope_id` columns of `invitations` move to a new `invitation_assignments` table, mirroring `role_assignments`: `id`, `invitation_id` (cascade on delete), `role`, `scope_id` (restrict on delete), unique on `(invitation_id, role, scope_id)` with nulls not distinct, `admin` is global (check), indexes on both foreign keys. An invitation with no row is a plain viewer, as an invitation with a null role is today.
- **Data migration.** The migration copies each invitation that has a role into one row, then drops `invitations.role`, `invitations.scope_id` and the two checks that used them. Pending invitations keep working.
- **Same rules per assignment.** The actor must be allowed to give each assignment (`canInvite` per entry). One refused assignment refuses the whole invitation, and nothing is written.
- **Managing an invitation.** `canManageInvitation` requires the actor to be allowed to give every assignment. A global manager reaches every invitation, a scoped manager the ones they sent and the ones with at least one assignment on a scope they manage.
- **Accepting.** The sender must still be allowed to give every assignment, otherwise the link is refused with the same single answer as today.
- **Editing.** A new mutation `updateInvitationAssignments` replaces the whole set of assignments of a pending invitation (not an expired one: resend it first, which also renews it). The row is locked until the end of the transaction, so that an acceptance and an edit take turns.
- **Who may edit.** The actor must be allowed to manage the invitation as it stands (`canManageInvitation`) and to give every assignment of the new set (`canInvite` per entry). Removing every assignment turns the invitation into a plain viewer one.
- **Link and email.** An edit keeps the link and the expiry and sends no email: the person accepts with the link they already have, and the acceptance page shows the roles as they are at that moment. The email already sent may list older roles; the edit dialog says so.
- **Duplicates.** The same pair twice in the input is refused by the schema, so the form shows the error instead of a database failure.
- **Limit.** At most 10 assignments per invitation (`MAX_INVITATION_ASSIGNMENTS`), to bound the form and the email.

## Conventions used throughout

- Domain rules stay in `packages/core/access` and never touch `Request` or `Response`.
- User-facing strings are French. Code, identifiers, comments, commit messages and documentation are English.
- Each top-level section below is one commit, and `pnpm lint` runs before each.

## 1. Database schema and migration

Commit: `feat: store the assignments of an invitation in their own table`

- `packages/db/src/schema/access.ts`: add `invitationAssignments` and its relations, remove `role`, `scopeId` and the two checks from `invitations`.
- Generate the migration (`0012_...`) and edit it by hand to copy existing rows before the columns are dropped.
- Update `documentation/database-diagram.mermaid` and show the diagram to the user.
- Tests in `packages/db/src/schema/access.test.ts`: the new constraints (duplicate, admin with a scope, cascade on delete, restrict on scope) and the copy of an existing invitation.

Done when: `make db-reset` applies the migration and the `packages/db` tests pass.

## 2. Rules and schemas in core

Commit: `feat: validate several assignments on an invitation`

- `schemas.ts`: `invitationSchema` takes `assignments: Assignment[]` (empty means viewer) instead of `role` and `scopeId`, refuses duplicates and more than `MAX_INVITATION_ASSIGNMENTS`, and keeps the per-entry rules (no `viewer`, no `public`, `admin` is global, a scope needs a role).
- `rules.ts`: `InvitationSubject` carries `assignments`; `canManageInvitation` follows the decisions above.
- `schemas.ts`: `updateInvitationAssignmentsSchema` shares the assignment list rules above.
- Tests in `schemas.test.ts` and `rules.test.ts`.

Done when: the core rule and schema tests pass.

## 3. Mutations and queries in core

Commit: `feat: create and accept invitations with several assignments`

- `mutations.server.ts`: `createInvitation` checks every assignment, every scope, inserts the invitation and its assignments in one transaction, and returns them. `acceptInvitation` inserts one `role_assignments` row per assignment. `resendInvitation`, `revokeInvitation` and the scope deletion check follow the new table. `updateInvitationAssignments(db, actorId, invitationId, assignments)` follows the editing decisions: it loads the invitation with `loadManagedInvitation`, refuses an expired one (`invitation_expired`, new error code), checks every new assignment and scope, then deletes and re-inserts the rows.
- `queries.server.ts`: `listInvitations`, `getInvitationByToken` and `senderCanStillInvite` return and check `assignments`; the scope `invitationCount` joins through `invitation_assignments`.
- Tests in `invitations.server.test.ts` and `access.server.test.ts`: several assignments created and accepted, one refused assignment writes nothing, a scoped manager reaches an invitation by any of its scopes, a sender who lost one right makes the link invalid. For editing: assignments replaced, emptied to a viewer invitation, an assignment the actor may not give refused with the old set kept, an invitation the actor cannot manage refused, an expired or accepted one refused, and an edit followed by an acceptance creates the new roles only.

Done when: the core tests pass against the database.

## 4. Invitation form and screens

Commit: `feat: pick several roles in the invitation form`

- New shared component `assignments-field.tsx`, used by the invitation dialog, the edit dialog and the user page (section 5), where a `single` prop removes the add and remove buttons. The person builds the assignments as `{role, scope}` pairs: each row has a « Rôle » select and a « Périmètre » select (« Global » or a scope), and a remove button. An « Ajouter un rôle » button adds a row. No row means « Lecteur (aucun rôle supplémentaire) », said in the description.
- The selects only offer what the rules allow, from the same `assignableAssignments` source as today: the roles the actor may give, and for the chosen role the scopes the actor may give it on. Choosing `admin` fixes the scope on « Global » and disables that select. A pair already in the form is refused inline, and so is the 11th row.
- `invitation-options.ts` returns the allowed pairs grouped by role, instead of a flat list of labelled options. Each row is posted as one `assignment` value in the existing `role:scopeId` format (`assignmentValue`), so the action reads all the repeated `assignment` values.
- `routes/admin.invitations.tsx`: parse the repeated `assignment` field; `invitations-screen.tsx` shows every label in the role column (badges, one line each); `routes/auth.invitation.$token.tsx` and `accept-invitation.tsx` list the planned roles; `emails/invitation-email.tsx` takes a list of labels.
- Tests: `invite-dialog.test.tsx`, `invitations-screen.test.tsx`, `accept-invitation.test.tsx`, `emails.test.tsx`, `invitation-options.test.ts`.
- Editing: a row action « Modifier les rôles » on `invitations-screen.tsx` (next to resend and revoke, visible for pending invitations only) opens an `EditInvitationDialog` with the same field, one row per current assignment. `routes/admin.invitations.tsx` handles a new `update` intent and calls `updateInvitationAssignments`. The success toast says « Les rôles de l’invitation ont été modifiés. » and `access-errors.ts` maps `invitation_expired` to a French message.
- Tests: `edit-invitation-dialog.test.tsx` (rows filled from the current assignments, submit, inline failure), `assignments-field.test.tsx` (add and remove a row, admin forces the global scope, scopes offered per role, duplicate refused), plus the screen test for the new action.
- Failures stay inline in the dialog and the success is a toast, as the UI rules say.

Done when: an editor on one scope and a member on another can be invited in one form, the roles of a pending invitation can be changed from the list, and the invited person gets the current ones after accepting.

## 5. User page assignment form

Commit: `feat: choose the role and the scope of a user assignment separately`

- `features/users/user-page.tsx`: replace the single « Attribuer un rôle » select of ready-made labels with `AssignmentsField` in its single-row mode (no « Ajouter un rôle » button, no remove button): a « Rôle » select and a « Périmètre » select, then « Attribuer ». The list of current assignments and the « Retirer » buttons do not change.
- `routes/admin.utilisateurs.$id.tsx`: the loader builds the allowed pairs with `buildInvitationOptions`'s sibling for a target user, from `assignableAssignments` filtered by `canAssign(actor, target, pair)` and without the pairs the user already holds, then groups them by role. The action still reads one `assignment` value (`role:scopeId`) and calls `assignRole`; nothing changes in core.
- A role with no scope left to give (every scope already held) is not offered, and when no pair is left the existing sentence « Vous ne pouvez attribuer aucun rôle supplémentaire à cet utilisateur. » shows.
- Tests: `user-page.test.tsx` (two selects, scopes offered per role, `admin` fixes « Global », nothing offered when no pair is left, submit posts the pair) and the route test of the action.

Done when: an admin can give `editor` on a chosen scope to a user from two selects, and the user page shows the new badge.

## 6. Seed and documentation

Commit: `docs: describe invitations with several assignments`

- `packages/seed`: `invitations.json` carries `roles: [{ role, scope }]`, like `accounts.json`; update `files.ts`, `read.ts`, `import.ts`, `export.ts` and their tests, and the demo data.
- `documentation/kickoff.md`: the invitation sentence in the Access module, and `roadmap.md` where it describes the invitation. Plans 003 and 004 are history and keep their wording.
- `README.md` only if a Makefile target changes (none expected).

Done when: `make db-reset` seeds the demo invitations and the export round-trips them.

## Backlog

Items touched: "The invitation list is paged in memory" (`listInvitations`). The filter now looks at several assignments but stays in memory, so the item stays open. No item is resolved by this plan.

## Points to confirm

- A role select and a scope select per row (one row only on the user page), with an « Ajouter un rôle » button, rather than a list of checkboxes of ready-made pairs.
- The limit of 10 assignments per invitation.
- An edit keeps the link and the expiry and sends no email, rather than resending a new link.
- An expired invitation cannot be edited until it is resent.
