# Plan 004 — Member role

Status: implemented, waiting for review of the pull request

Source: `documentation/kickoff.md` (Access module: roles, Rights by role, Assigning roles) and plan 003 (Access module and admin shell), which this plan extends.

## Goal

Add a `member` role, ranked between `user` and `editor`. At the end the ranked roles are `admin` > `manager` > `editor` > `member` > `user` > `public`. A `member` is someone who takes part in the club's life: more than a reader (`user`), less than someone who edits content (`editor`). Like `manager` and `editor`, it is stored as a role assignment and can be global or scoped. Managers and admins can give it, invite with it and take it back, within the same rules as the other roles.

## Out of scope

- What a `member` can actually do. "Participate" is not defined yet and there is no content to participate in (no comments, events or member-only areas). This plan only adds the rank and makes it assignable. The plans that introduce those features (pages, posts, and any later participation feature) decide what `member` unlocks and use `canView` and `effectiveRole` as usual.
- Access to the administration area. It stays reserved to `editor` and above, so a `member` never sees `/admin`.
- Changing the rights of the existing roles.

## Decisions taken in this plan

Each is listed again under "Points to confirm", because the request leaves room for another reading.

- **Rank.** `member` sits strictly between `user` and `editor`. Ranks become `admin` 5, `manager` 4, `editor` 3, `member` 2, `user` 1, `public` 0. The rank only lives in code (`RANK` in `rules.ts`), never in the database, so the position of the new value in the database enum does not matter.
- **Stored role.** `member` is stored like `admin`, `manager` and `editor`. `user` stays implicit and is never stored.
- **Global or scoped.** A `member` assignment can have a scope or not. Only `admin` is restricted to a global assignment.
- **Effective role.** Unchanged: the highest role among the global assignments and the ones on the content's scope, at least `user`. A scoped `member` is therefore `member` on that scope and `user` elsewhere.
- **Assigning, revoking, inviting.** The existing rules apply unchanged: the actor is a manager or an admin, holds at least the given role on the given scope (or globally for a global assignment), does not change their own assignments and is not outranked by the target. A scoped manager can give `member` on their own scopes only. An `editor` still never manages assignments.
- **Existing data.** Nothing is migrated: existing accounts keep the role they have, and plain users stay plain users.
- **Admin access.** `member` does not reach the administration area. The threshold stays `editor`.
- **French label.** `Membre`, shown as "Membre · Partenaires" or "Membre · global" like the other roles.

## Conventions used throughout

- Domain rules stay in `packages/core/access` and never touch `Request` or `Response`. Routes in `apps/pwa` stay thin.
- All user-facing strings are French. Code, identifiers, comments, commit messages and documentation are English.
- Each top-level section below is one commit. Database-backed tests create their client in a `beforeAll` hook and skip without `DATABASE_URL`.

## 1. Database schema

Commit: `feat: add the member role to the database`

- `packages/db/src/schema/access.ts`: add `member` to the `role` enum (`['admin', 'manager', 'member', 'editor']`, in rank order for readability).
- Migration `0003_member_role` generated with `make db-generate`. It must be an `ALTER TYPE "public"."role" ADD VALUE 'member'` (before `editor`), not a drop and recreate, so the existing assignments and invitations are untouched. A value added to an enum cannot be used in the transaction that adds it, so the migration contains nothing else.
- The check constraints (`role_assignments_admin_is_global`, `invitations_admin_is_global`, `invitations_scope_needs_role`) do not mention `member`, so they stay as they are.
- `documentation/database-diagram.mermaid` updated and shown to the user for review (guideline).
- Schema test: a `member` assignment is accepted with and without a scope, and an invitation can carry `member` with a scope.

Done when: `make db-reset` applies the migration on a database that already holds assignments, and existing rows are unchanged.

## 2. Access rules in core

Commit: `feat: add the member role to the access rules`

- `packages/core/src/access/types.ts`: `ROLES` becomes `['admin', 'manager', 'editor', 'member', 'user', 'public']` and `ASSIGNABLE_ROLES` gains `member`.
- `packages/core/src/access/rules.ts`: `RANK` gets `member` and the ranks above shift. `assignableAssignments` lists the `member` option, global and for each scope, ahead of `editor`; the filter by `checkAssignment` already hides what the actor cannot give.
- `packages/core/src/access/schemas.ts`: nothing to change by hand, since the schemas use `ASSIGNABLE_ROLES`. A test confirms that `member` is accepted by the assignment and invitation schemas, with and without a scope, and that an `admin` with a scope is still refused.
- Unit tests: extend the existing tables with `member`, in particular
  - `atLeast` and `roleRank` for every pair of roles;
  - `effectiveRole` with a scoped `member` (member on its scope, user elsewhere and on content without a scope) and with a global `member` plus a scoped `editor`;
  - `canAssign`, `canRevoke` and `canInvite`: a global manager gives `member` globally and on any scope; a scoped manager gives it only on their scopes and never globally; an `editor` and a `member` cannot give it; an actor cannot give `member` to a target who outranks them;
  - `canView`: a `member` sees what needs `user` or `member`, not what needs `editor`;
  - `assignableAssignments` for a scoped manager, a global manager and an admin.

Done when: the rules tests fail if `member` is moved or removed, and `packages/core` still builds with no import from `apps/*`.

## 3. Mutations and queries in core

Commit: `test: cover the member role in the access mutations`

The mutations load the actor and the target from the database and apply the rules, so no production code should need to change. This section checks that claim.

- Run the database tests of `mutations.server` and `invitations.server` with `member` cases: assign and revoke `member` (global and scoped), invite with `member` and accept the invitation, and the last-admin protection unaffected by `member`.
- A user who holds only `member` is not treated as a manager: they cannot assign, invite or delete.
- If a mutation turns out to depend on the list of roles (a hard-coded list or a numeric rank), fix it in this commit and record it under "Deviations and findings".

Done when: assigning, revoking and inviting with `member` behave exactly like `editor`, and the test suite shows it.

## 4. Seed

Commit: `feat: add a member account to the demo seed`

- `packages/db/src/seed-admin.ts`: `DemoRole` gains `member`, and the demo accounts get a `member@hoopers-club.local` account named `Membre`, next to the existing editor. Running the seed twice still changes nothing.
- Test: the seed creates and keeps one `member` assignment.

Done when: after `make db-reset` the seeded database has a demo `member` account.

## 5. Administration and account screens

Commit: `feat: offer the member role in the administration`

- `apps/pwa/app/features/access/roles.ts`: `ROLE_LABELS` gets `member: 'Membre'`.
- `apps/pwa/app/routes/admin.invitations.tsx`: the `label` helper types its role as `'admin' | 'manager' | 'editor'`. Replace it with the shared `AssignableRole` type so it cannot drift again.
- Check the users screen, the invitations screen and the account page: the role chooser lists `member` where the actor may give it, the assignment badges show "Membre · …", and a refused action shows the existing French message.
- Keep the admin threshold at `editor` in `admin.tsx`, `admin._index.tsx`, `admin.compte.tsx`, `compte.tsx` and `_public._index.tsx`. A `member` signing in lands on the public site and `/compte`, and `/admin` shows "Accès refusé".
- Tests: a scoped manager sees `member` only for their scopes, a global manager sees it globally too, a `member` gets a 403 on `/admin` and stays on `/compte`, and the label shows in the lists.

Done when: an admin can invite someone as a scoped `member`, the invitee sees "Membre · <scope>" on their account page, cannot enter the administration, and an admin can take the role back.

## 6. End-to-end tests

Commit: `test: add member role end-to-end tests`

- Extend the Playwright access tests on top of the existing fixtures: a `member` is redirected to `/compte` rather than `/admin`, sees an access denied page on `/admin`, and does not see the administration link on the home page; an admin gives a user the `member` role from the users screen and takes it back.
- The fixture that creates accounts with a role accepts `member`.

Done when: `make test-e2e` passes.

## 7. Documentation

Commit: `docs: document the member role`

- `documentation/kickoff.md`: the Access module list of roles (six ranks), the stored roles (`admin`, `manager`, `member`, `editor`), a line in Rights by role saying that `member` is the participation rank, defined by the plans that add participation features, and that it has no access to the administration; the Assigning roles section needs no new rule.
- `README.md`: the roles in a few lines, if they are listed there.
- `documentation/roadmap.md`: add this plan as 004 and renumber the following plans (Media becomes 005, and so on, with their dependency column), or record it as a plan outside the sequence if you prefer to keep the numbers.
- `documentation/database-diagram.mermaid` is checked against the final schema.
- `documentation/plans/index.md` marked done at the end, and a "Deviations and findings" section added to this plan.

Done when: the documentation lists six roles and says where `member` fits.

## 8. Plans index

Commit: `docs: add plan 004 — Member role`, the first commit on the branch, before the implementation commits.

- `documentation/plans/index.md` lists this plan.

## Order and dependencies

1 → 2 → 3 → 4 → 5 → 6 → 7. Section 2 needs no database and could be done first. Section 3 needs 1 and 2, section 4 needs 1, section 5 needs 2, section 6 needs 4 and 5.

## Verification before finishing

- `make db-reset`, then `make dev`: sign in as the seeded admin, invite an address as a scoped `member`, accept the invitation in a private window, check the account page and that `/admin` is refused.
- `make check` and `make test-e2e` pass, and the CI is green.
- `pnpm lint` before every commit, and the database diagram shown after the schema change.

## Risks and points to confirm

- **Points to confirm:** what `member` means in practice (here: a rank only, no new right in this plan); that it can be scoped; that it does not reach the administration; that existing users are not migrated; the label "Membre"; the plan numbering (see below).
- **Plan numbering.** `documentation/roadmap.md` already uses 004 for Media. This plan takes 004 because it is the next free index in `documentation/plans/`, and the roadmap is renumbered in section 7. If you prefer, the Media plan keeps 004 and this one takes another index, and the branch is renamed.
- **Rank constants.** The ranks are numbers in `rules.ts`. Inserting a role shifts the ones above it. Nothing else compares raw numbers today (callers use `atLeast`), but section 3 verifies it, and a test pins the order of every role.
- **Enum change.** `ALTER TYPE … ADD VALUE` is not reversible without recreating the type. The migration is additive and safe on a populated database, but rolling it back means a manual step if a `member` row already exists.
- **A rank with no rights.** Until a feature uses it, `member` behaves exactly like `user` everywhere, apart from being visible in the administration. That is intended, but it means the role is only testable through the access rules until the participation features exist.
- **Higher thresholds.** Content that needs `editor` is not visible to a `member`, and content that needs `member` is not visible to a `user`. Later plans must choose each `minRole` deliberately, since `member` now exists as a value to pick.

## Deviations and findings

Recorded while implementing, so that the plan and the code agree.

- **Mutations (section 3):** no production change was needed. The mutations and invitations already depend only on the rules, so adding `member` to the rank table was enough. The section became tests only.
- **Seed and README (section 4):** the README table of demo accounts lists the new `member@hoopers-club.local` account.
- **Tests that listed the options exactly:** the users route test, and the two end-to-end assertions on what a scoped manager is offered, now include `Membre`.
- **Roadmap (section 7):** this plan is inserted as 004 and the following plans are renumbered 005 to 012 in `documentation/roadmap.md`. Nothing else referred to those numbers.
