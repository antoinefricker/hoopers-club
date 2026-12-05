# Plan 003 — Access module and admin shell

Status: implemented, waiting for review of the pull request

Source: `documentation/kickoff.md` (Access module: roles, scopes, Viewing, Rights by role, Assigning roles, Authentication, Features; File tree) and `documentation/roadmap.md` (plan 003). It builds on plan 002 (authentication).

## Goal

Turn the signed-in identity into rights. At the end, roles and scopes exist in our own tables, the rules that decide what a user may do live in `packages/core/access`, and an administration area lets `manager` and `admin` users manage scopes, users (search, role assignments, deletion) and invitations. Users can edit their own name, email address and password. New accounts can only be created by an invitation, which closes the sign-up story started in plan 002. Visitors are redirected to the login page, and signed-in users whose rank is too low see an explicit "access denied" page.

## Out of scope

- Content rights that need content: viewing and editing pages, posts, layouts, menus and images (their plans). This plan delivers the primitives they will call (`effectiveRole`, `canView`) and the rules for managing access itself.
- Pages, posts, menus, media and push notifications; deployment and observability.
- Storybook (introduced with the layout blocks).

## Conventions used throughout

- Domain rules live in `packages/core/access` and never touch `Request` or `Response`. Route loaders and actions in `apps/pwa` stay thin: parse the input, check access with a guard, call the domain module, return the result.
- The access functions take the actor (the signed-in user's assignments) as an argument and enforce the rules themselves, so the web app and the worker cannot bypass them.
- All user-facing strings are French. Code, identifiers, comments, commit messages and documentation are English.
- Exact versions of any new dependency are checked against current documentation at implementation time.
- Each top-level section below is one commit, except section 8, which has two. Database-backed tests create their client in a `beforeAll` hook and skip without `DATABASE_URL` (the lesson of the plan 002 CI failure).

## Decisions taken in this plan

These refine the kickoff. Each is listed again under "Points to confirm" because the kickoff leaves room for another reading.

- **Stored roles.** Only `admin`, `manager` and `editor` are stored. `user` is implicit for every account and `public` is a visitor, so neither has a row. A scoped `user` assignment would add nothing, and the kickoff example `{ role: user, scope: null }` is represented by having an account.
- **`admin` is global.** An `admin` assignment never has a scope (a database check enforces it). `manager` and `editor` can be global or scoped.
- **Effective role.** For a scope S, the effective role is the highest role among the user's assignments that have no scope or that have scope S; at least `user` for a signed-in user, `public` for a visitor.
- **Assigning.** The actor must be a manager or an admin (an `editor` never manages assignments, even for the role they hold), and may assign role R on scope S when their effective role on S is at least R. Assigning a global role (no scope) needs a global assignment of at least R. A scoped actor never assigns a global role. Nobody changes their own assignments.
- **"Outranks".** An actor cannot change the assignments of a user whose highest role (in any scope) is strictly above the actor's highest role (in any scope). Equal ranks are allowed, inside the actor's own scopes.
- **Last admin.** The last global `admin` assignment cannot be removed, so the site can never be left without an administrator.
- **Invitations.** An invitation carries an email address, one role with an optional scope (or none, meaning a plain user), the inviter and an expiry of 7 days. Only a hash of its token is stored. It can be resent (a new token replaces the old one) or revoked, and it works once. The kickoff says an invitation fixes the invitee's role assignments; a user needing several can be given the others from the users screen.
- **Accepting an invitation.** The invitee chooses a name and a password (12 to 128 characters) on `/auth/invitation/<token>`. The account is created with a verified email, the assignment is created, and the user is signed in. Later they can also sign in with a one-time code or Google, since those match the same address.
- **Deleting a user.** Only an `admin` deletes an account; a `manager` can revoke roles but not delete. Nobody deletes their own account, and the last global `admin` cannot be deleted. Deleting removes the account, its sessions, its credentials and its assignments (cascade). What the user created elsewhere is kept: invitations they sent and, in later plans, their content keep their rows with the author cleared. A confirmation naming the account is required, and the action cannot be undone.
- **User list.** Search and pagination happen on the server: `?q=` matches the name or the email (case-insensitive, partial), the list is ordered by name and shows 20 users per page with `?page=`. The search and the page live in the URL, so they can be bookmarked and survive a reload.
- **Who sees what.** `editor` and above reach the admin area. Users and invitations need `manager` or above, scopes need `admin`. A `manager` sees every user (name, email, assignments) but can only assign inside the scopes they hold. A scoped manager sees and manages invitations they created or that carry one of their scopes.
- **Account page.** The signed-in user can change their name, their email address and their password (with the current password), and sees their assignments read-only.
- **Changing the email address.** Only the account's owner changes it, from `/compte` (an admin cannot change someone else's address). It takes two confirmations, using Better Auth's change-email flow: a link sent to the current address approves the change, then a link sent to the new address verifies it, and the address only changes after the second. So a stolen session alone cannot take the account over. The answer to the request is the same whether or not the new address is already taken, and no account is touched until both links are used. The sessions stay open. A Google account already linked to the user keeps working, since it is linked by its own identifier and not by the address.

## 1. Database schema

Commit: `feat: add access schema and migration`

- `packages/db/src/schema/access.ts`:
  - an enum `role` with `admin`, `manager` and `editor`;
  - `scopes`: `id` (uuid), `name` (unique, case-insensitive), `created_at`;
  - `role_assignments`: `id`, `user_id` (references `user`, cascade), `role`, `scope_id` (references `scopes`, restrict, nullable), `created_by` (references `user`, set null), `created_at`; unique on `(user_id, role, scope_id)` with nulls treated as equal, and a check that `admin` has no scope;
  - `invitations`: `id`, `email` (lower case), `token_hash` (unique), `role` and `scope_id` (nullable, same rules as an assignment), `invited_by` (references `user`, set null), `expires_at`, `accepted_at`, `created_at`; a partial unique index on `email` where `accepted_at` is null, so an address has at most one pending invitation.
- Migration `0002_access` generated with `make db-generate`.
- `documentation/database-diagram.mermaid` updated and shown to the user for review (guideline).

Done when: `make db-reset` applies the migration, and the check and unique constraints reject the invalid rows in a test.

## 2. Access rules in core

Commit: `feat: add access rules to core`

- `packages/core/access/types.ts`: `Role` (`admin`, `manager`, `editor`, `user`, `public`), `Assignment` (`{ role, scopeId }`), the rank of each role and `Actor` (the user id and their assignments).
- `packages/core/access/rules.ts`, pure functions with no database. The `can*` checks return a decision (`allowed`, or refused with a reason: `invalid_assignment`, `self`, `outranked`, `insufficient_role` or `out_of_scope`), so the app maps each reason to a French message. An extra `assignableAssignments(actor, scopeIds)` lists what the actor may give, for the choices offered by the screens:
  - `roleRank`, `atLeast(role, minimum)`;
  - `effectiveRole(assignments, scopeId)` and `highestRole(assignments)`;
  - `canView(effectiveRole, minRole)`;
  - `canAssign(actor, target, assignment)` and `canRevoke(actor, target, assignment)`, applying the decisions above (own assignments, outranking, global versus scoped, `admin` global only);
  - `canManageScopes(actor)`, `canManageUsers(actor)`, `canInvite(actor, assignment)` and `canDeleteUser(actor, target)` (admin only, not oneself).
- `packages/core/access/schemas.ts`: Zod schemas for an assignment, a scope name (trimmed, 1 to 60 characters), an invitation and a name and password for accepting.
- Unit tests, written as tables of cases: every pair of roles for assigning, revoking and deleting, scoped versus global, equal and higher ranks, own assignments, `admin` with a scope rejected, and the effective role with several assignments.

Done when: the rules are covered by tests that fail when a rule is changed, and `packages/core` still builds with no import from `apps/*` or a web framework.

## 3. Scopes and assignments in core

Commit: `feat: add scopes and role assignments to core`

- Add `@hoopers-club/db` as a dependency of `packages/core` (the boundary rules already allow it).
- `queries.server.ts`: `getAssignments(db, userId)`, `listUsers(db, { query, page, pageSize })` (users with their assignments, filtered by name or email, ordered by name, with the total count), `listScopes(db)` with the number of assignments and, later, content using each scope.
- `mutations.server.ts`: `createScope`, `renameScope`, `deleteScope` (refused with the list of blockers while assignments or content use it), `assignRole` and `revokeRole`, each taking the actor and enforcing `canAssign` and `canRevoke`, and `deleteUser` enforcing `canDeleteUser`, each including the last-admin protection. Errors are typed, so the app maps them to French messages.
- Tests against the database (skipped without `DATABASE_URL`): scope uniqueness and blocked deletion, assigning and revoking within and outside the actor's scopes, the last admin (revoked or deleted), a user's deletion removing their sessions, credentials and assignments but not the invitations they sent, search matching name and email, paging and the total, and that a failed rule changes nothing.

Done when: every mutation refuses what the rules forbid and a rejected call leaves the database unchanged.

## 4. Invitations in core

Commit: `feat: add invitations to core`

- `mutations.server.ts`: `createInvitation` (checks `canInvite`, refuses an address that already has an account or a pending invitation, stores the token hash and returns the token once), `resendInvitation` (new token and expiry), `revokeInvitation`, and `acceptInvitation` (checks the token, the expiry and that it was not used; in one transaction creates the verified user and its credential account with a hashed password, creates the assignment and marks the invitation accepted).
- `queries.server.ts`: `listInvitations(db, actor)` and `findInvitationByToken(db, token)`.
- Tokens: 32 random bytes, base64url, compared by their SHA-256 hash.
- `canManageInvitation` (in `rules.ts`) decides who may resend or revoke an invitation: the actor must be allowed to grant what it carries, and it must be within reach (a global manager reaches all, a scoped manager the ones they sent and the ones on their scopes). `listInvitations` filters with it.
- `acceptInvitation` takes the password hasher as a parameter, so that `packages/core` never imports Better Auth: the web app passes Better Auth's own hash function. It is refused, with one answer (`invitation_invalid`) for every reason, when the link is unknown, used, expired or revoked, and also when its sender is gone or can no longer grant the role: an invitation never outlives the authority of the person who sent it.
- A pending invitation holds its address even once expired: the admin resends or revokes it.
- Tests against the database: the whole life of an invitation, an expired, used, revoked or replaced token is refused, an existing address is refused, and two simultaneous acceptances create one account.

Done when: accepting an invitation yields a user that can sign in with the chosen password and holds the invited role.

## 5. Seed and housekeeping

Commit: `feat: grant the first account the admin role`

- `seedAdmin` also ensures the global `admin` assignment, even when the account already exists (an account seeded by plan 002 gets its role on the next `make db-seed`). Running it twice changes nothing.
- The daily purge job also deletes invitations that expired more than 30 days ago, and logs how many.
- Tests: the seed grants and keeps one assignment, and the purge removes only old invitations.

Done when: after `make db-reset` the seeded account holds the global `admin` role, and running `make db-seed` again keeps a single assignment.

## 6. Access guards and the "access denied" page

Commit: `feat: add access guards and the access denied page`

- `app/lib/session.server.ts`: `getAccess(request)` returns the user and their assignments, and `requireRole(request, minimum, options?)` redirects a visitor to `/auth/login?redirectTo=…` (as `requireUser` does) and throws a 403 response for a signed-in user whose rank is too low.
- `root.tsx` shows a French "Accès refusé" page for a 403, with a link home.
- Tests: the guards for a visitor, a user, an editor and a manager, and the 403 page.

Done when: a route calling `requireRole(request, 'manager')` redirects a visitor, shows the access denied page to a plain user and lets a manager through.

## 7. Administration shell

Commit: `feat: add the administration shell`

- shadcn/ui components as needed (Sidebar or navigation, Table, Select, Badge, Dialog, Dropdown menu, Sonner or Alert for confirmations).
- `admin.tsx` layout guarded by `requireRole(request, 'editor')`, with the navigation filtered by the user's rank (Users and Invitations for `manager`, Scopes for `admin`) and the sign-out button, and `admin._index.tsx` as a short dashboard listing what the user can manage.
- The layout is responsive and keyboard accessible, in French.
- Tests for the navigation by rank.

Done when: an `editor` sees only the dashboard, a `manager` also sees Users and Invitations, and an `admin` also sees Scopes.

## 8. Scopes and users screens

Commits: `feat: add the scopes screen` and `feat: add the users screen`

- Scopes (`admin.scopes.tsx`): list with the number of assignments, create, rename, and delete with the blockers listed when it is refused. Confirmation before deleting.
- Users (`admin.users._index.tsx` and `admin.users.$id.tsx`): the list of users with their assignments, a search box and previous and next page links (state in the URL), and a user page to add and remove assignments and, for an `admin`, to delete the account after a confirmation that names it. The role and scope choices offered are only those the actor may assign, and the actions the rules refuse are hidden or disabled, with the server enforcing them anyway.
- Form schemas in `app/features/scopes/` and `app/features/users/`, French errors for every typed error of the domain module.
- Component and loader tests: a scoped manager sees only their scopes in the choices, an `admin` assignment cannot be given a scope, and a refused action shows a French message, searching narrows the list and keeps the page in the URL, and deleting needs the confirmation.

Done when: an `admin` can create a scope, give a user a scoped `editor` role and take it back, find a user by searching, and delete an account; the last admin cannot be removed or deleted, and a `manager` has no delete action.

## 9. Invitations screen and acceptance

Commit: `feat: add invitations and the acceptance page`

- A French invitation email template in `app/emails/` and `mail.server.ts` reuse (the link contains the token and is valid for 7 days).
- `admin.invitations.tsx`: list pending invitations with their role, scope, inviter and expiry, create, resend and revoke.
- `auth.invitation.$token.tsx`: shows who invited the user, asks for a name and a password (with confirmation), calls `acceptInvitation`, signs the user in through Better Auth and redirects to `/compte`. An invalid, expired or used token shows a French explanation.
- A rate limit on this route (the token is long and random, but the route still must not be a free oracle), and the same response whether a token never existed or was used.
- Tests: the forms and loaders, and that a token never reaches a log line or an error message.

Done when: an invitation sent from the admin arrives in Mailpit, its link creates the account with the invited role and signs the user in.

## 10. Account page

Commit: `feat: let users edit their name, email and password`

- `compte.tsx` gains a form to change the name, a form to change the password (current password, new password with the plan 002 rules, other sessions kept or revoked: revoked, to match the reset flow), and a read-only list of the user's assignments.
- A form to change the email address, backed by Better Auth's `user.changeEmail` with the confirmation through the current address (`sendChangeEmailConfirmation`) and the verification of the new one (`emailVerification.sendVerificationEmail`). Two French email templates in `app/emails/` (approve the change, from the current address; confirm the new address), sent in the background like the other authentication emails. Rate limits on the change-email route, like the other authentication routes.
- After the second confirmation the user lands on `/compte` with a French message, and the account shows the new address.
- Tests for the three forms: validation, the French errors for a wrong current password or an invalid or expired link, and a successful change.

Done when: a user changes their name, their email address (through the two emailed links) and their password from `/compte`, the old password stops working, and the old address can no longer sign in.

## 11. End-to-end tests

Commit: `test: add access end-to-end tests`

- Playwright tests on top of the plan 002 fixtures (accounts created per test, with a role when needed): a visitor is redirected from `/admin` and returns after signing in; a plain user sees the access denied page; an `editor` sees the dashboard only; an `admin` creates a scope, invites a user, the email arrives, the invitee accepts, lands on `/compte` and holds the invited role; a scoped manager cannot assign `admin` or a role on another scope; the last admin cannot be removed or deleted; an `admin` finds a user by searching and deletes the account, which can then no longer sign in; a `manager` has no delete action; an invitation link works once and expires; the account page forms: name, password, and the email change through the two emailed links, after which the old address no longer signs in and the new one does.
- CI needs no change: the end-to-end job already runs Mailpit and the seed.

Done when: `make test-e2e` and the CI end-to-end job pass.

## 12. Documentation

Commit: `docs: document the access module`

- `documentation/kickoff.md`: record the decisions of this plan in the Access module (stored roles, implicit `user`, `admin` global, effective role, assigning and "outranks", last admin, deleting a user, invitations and their acceptance, who sees what), and update the file tree (`admin.tsx` and its routes, `auth.invitation.$token.tsx`, `features/users`, `features/scopes`).
- `README.md`: how to invite a user locally, and the roles and scopes in a few lines.
- `documentation/database-diagram.mermaid` is checked against the final schema.
- `documentation/plans/index.md` and the `documentation/roadmap.md` "Implemented" column when the plan is done, and a "Deviations and findings" section in this plan.

Done when: a new developer can invite a user and read how rights are evaluated from the documentation alone.

## 13. Plans index

Commit: included in the plan commit (`docs: add plan 003 — Access module and admin shell`), before the implementation commits.

- `documentation/plans/index.md` lists this plan.

## Order and dependencies

1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11 → 12. Section 2 needs no database and could be done first. Section 3 needs 1 and 2, section 4 needs 3. Section 5 needs 3. Sections 6 and 7 need 3; section 8 needs 6 and 7; section 9 needs 4, 6 and 7; section 10 only needs plan 002 and can move anywhere after 6. Section 11 runs the screens of 8 to 10.

## Verification before finishing

- `make db-reset`, then `make dev`: sign in as the seeded admin, create a scope, invite an address, open the email in Mailpit, accept the invitation in a private window, and check the new user's rights.
- `make check` and `make test-e2e` pass, and the CI is green, including the end-to-end job.
- `pnpm lint` before every commit, and the database diagram shown after the schema change.

## Deviations and findings

Recorded while implementing, so that the plan and the code agree.

- **Rules (section 2):** the `can*` checks return a decision with a reason (`invalid_assignment`, `self`, `outranked`, `insufficient_role`, `out_of_scope`), and a manager or admin rank is required before anything else, so an `editor` never manages assignments. `assignableAssignments` and `canManageInvitation` were added.
- **Mutations (sections 3 and 4):** they take the actor's id and load the actor and the target fresh inside a transaction, rather than receiving a loaded actor. Giving a role the user already has is a no-op. `deleteScope` also deletes the accepted invitations that mention the scope (history), and refuses on pending ones. The operations that can remove an admin lock the admin rows first. `acceptInvitation` takes the password hasher as a parameter so that `packages/core` never imports Better Auth.
- **Invitations (section 4):** an invitation is refused at acceptance when its sender no longer exists or can no longer give the role. An expired invitation still holds its address until it is resent or cancelled.
- **Seed (section 5):** `seedAdmin` was split into `createAccount` (a verified account with a password and no role, also used by the end-to-end fixtures) and `grantAdmin`. The purge job also deletes accepted invitations once they expired more than 30 days ago.
- **Guards (sections 6 and 10):** `requireAccess` was added next to `requireRole`, for pages that need the assignments but no rank.
- **Shell (section 7):** the shadcn sidebar's `use-mobile` hook was rewritten with `useSyncExternalStore`, which also satisfies the React hooks lint rule. The admin URLs are in English (`/admin/users`, `/admin/invitations`, `/admin/scopes`) like the rest of the routes, with French labels.
- **Screens (sections 8 and 9):** deleting an account needs the account's email typed, checked on the server too. Invitations are emailed from the admin action itself, so that a failure can be shown ("Renvoyer"). A rate limiter backed by the `rate_limit` table was added for the invitation page. The root error page shows a French message for a 429.
- **Email change (section 10):** it uses Better Auth's change-email flow with both confirmations. The confirmation message says "Si le changement est possible…", since nothing is sent when the new address is already taken.
- **End-to-end tests (section 11):** the Playwright config runs one worker, since the tests share the rate limit counters and the mailbox. Each test deletes what carries its own id.
- **Finding: refused forms answer 200.** A form returns the page again with the French message and a 200 status: React Router keeps the status of the loaders for a document post, not the 400 returned by the action. The tests check the message and the unchanged database.
- **Finding: Better Auth's change-email is enumeration-safe.** Asked to change to a taken address, it answers like a success and sends nothing. The seed finds the first account by its address, so after that account changes its address `make db-seed` would create a second one: the infrastructure plan must run the seed once, at the first deployment.
- **Finding: database tests skip in the CI `check` job.** It has no Postgres, so the database-backed tests of `packages/core`, `packages/db` and `apps/worker` (about 70) are skipped there. The end-to-end job covers the same behaviour through the screens, but a Postgres service in the `check` job would run them as unit tests too.
- **Finding: the client-address requirement applies to the invitation page** as well (see plan 002): the proxy must overwrite `X-Forwarded-For`.

## Risks and points to confirm

- **Points to confirm** (each is a decision above): `user` implicit and never stored; `admin` global only; one assignment per invitation; the definition of "outranks"; managers seeing every user; account creation at acceptance with a name and a password; email change in two steps (approval from the current address, then verification of the new one), by the owner only; invitations valid for 7 days; last-admin protection; only an `admin` deletes users, with no undo; 20 users per page.
- The rules are the heart of this plan and easy to get subtly wrong. They are pure functions with exhaustive table tests, and the screens never decide: they only ask the domain module and hide what it refuses.
- Creating the user at acceptance bypasses Better Auth's closed sign-up, by inserting the user and the credential account ourselves, as the seed does. This depends on Better Auth's table shape and password hash format. The seed and the end-to-end tests already exercise it, and signing in after acceptance goes through Better Auth, so a mismatch shows up at once.
- Sending the invitation email must not block or fail the creation: as for the plan 002 emails, a send failure is logged and the admin can resend.
- A user list visible to every manager is a privacy choice. It fits a club, but a scoped manager could be limited to users who hold a role in their scopes if this proves too open.
- Deleting a user is irreversible and cascades. Later plans that add content with an author must clear the author on deletion (`on delete set null`) rather than delete the content, and say so in their schema section.
- The last-admin check and concurrent changes: the check and the revocation run in one transaction with a lock on the admin rows, and a test covers two simultaneous revocations.
- The shadcn components this plan adds (sidebar, table, dialog) are the first large UI pieces. Confirm they work with the React Router 8 setup and Tailwind v4 before building screens on them.
- The change-email flow is Better Auth's own: its option names, the number of emails it sends and where the links point are checked against the documentation at implementation time. If the two-step flow proves too heavy for a club, the fallback is verification of the new address only, plus a notice sent to the old one.
- The seed finds the first account by its email address. Once that account has changed its address, running `make db-seed` again would create a second account with the seed address. This is harmless locally (`make db-reset` starts clean) but the infrastructure plan must run the seed once, at the first deployment, and not on every release.
- The client-address requirement for rate limits (plan 002) applies to the invitation route too, and stays a point for the infrastructure plan.
