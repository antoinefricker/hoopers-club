# Plan 005 — Rename the `user` role to `viewer`

Status: implemented, waiting for review of the pull request

Source: `documentation/kickoff.md` (Access module: roles, Viewing, Rights by role) and plans 003 (Access module) and 004 (Member role), whose wording this plan changes.

## Goal

Rename the implicit base role `user` to `viewer`. At the end the ranked roles are `admin` > `manager` > `editor` > `member` > `viewer` > `public`. Behaviour does not change: every signed-in account is at least a `viewer`, the role is never stored and can never be assigned, and nothing gains or loses a right.

The reason is vocabulary. "User" names both the account (the `user` table, the users screen) and the lowest role, which makes sentences like "a user who holds only `member`" ambiguous. `viewer` says what the role allows: reading restricted content.

## Out of scope

- The account itself: the Better Auth `user` table, `userId`, `UserPage`, `/admin/utilisateurs`, the "Utilisateurs" screen and every sentence that means "a person with an account" keep the word user.
- Any change to ranks, rights, the admin threshold (`editor`) or the assignable roles.
- Renaming `member`, or adding rights to `viewer`.

## Decisions taken in this plan

Each is listed again under "Points to confirm".

- **Identifier.** `user` becomes `viewer` in `ROLES`, `RANK` and the `Role` type. The rank stays `1`.
- **Never assignable.** `viewer` is implicit like `user` was: it is not in `ASSIGNABLE_ROLES`, not in the database `role` enum, and every entry point refuses it. Tests pin this (see sections 1 and 2), and the old name `user` is refused too, so the rename cannot leave a back door.
- **No migration.** `user` was never stored: the database `role` enum only holds `admin`, `manager`, `member` and `editor`. The database, the migrations and `documentation/database-diagram.mermaid` do not change.
- **French label.** `Utilisateur` becomes `Lecteur` wherever it names the role: the role label, the badge on the account page, the "rôle de base" sentences and the invitation form. "utilisateur" stays where it means an account ("Cet utilisateur a un rôle supérieur au vôtre", "Aucun utilisateur").
- **Invitation form.** `Utilisateur (aucun rôle supplémentaire)` becomes `Lecteur (aucun rôle supplémentaire)`.
- **Demo account.** `user@hoopers-club.local` becomes `viewer@hoopers-club.local`, named like the other demo accounts. Existing local databases keep the old account until `make db-reset`.
- **Documentation.** Plans 001 to 004 are history and keep their wording. Living documents (`kickoff.md`, `roadmap.md`, `README.md`) are updated.

## Conventions used throughout

- Domain rules stay in `packages/core/access` and never touch `Request` or `Response`.
- User-facing strings are French. Code, identifiers, comments, commit messages and documentation are English.
- Each top-level section below is one commit, and `pnpm lint` runs before each.

## 1. Access rules in core

Commit: `refactor: rename the user role to viewer in the access rules`

- `packages/core/src/access/types.ts`: `ROLES` becomes `['admin', 'manager', 'editor', 'member', 'viewer', 'public']`; update the doc comments that name `user` as the implicit role.
- `packages/core/src/access/rules.ts`: `RANK.user` becomes `RANK.viewer`, and the two `'user'` fallbacks in `effectiveRole` and `highestRole` become `'viewer'`. Comments follow ("at least `viewer`").
- Tests: `rules.test.ts` uses `viewer`.
- **Test that `viewer` cannot be set:** in `schemas.test.ts`, the assignment schema and the invitation schema both refuse `viewer` (with and without a scope), and still refuse `user`, `public` and an `admin` with a scope. Replace the existing "the implicit role user" case rather than leaving it behind. A test also checks that `ASSIGNABLE_ROLES` contains neither `viewer` nor `public`.
- Search `packages/core` for any other `'user'` role literal, including the database-backed tests (`access.server.test.ts`, `invitations.server.test.ts`). The mutation tests add a case where assigning `viewer` and inviting with `viewer` are rejected before anything is written.

Done when: `grep -rn "'user'" packages/core` finds no role literal and the core tests pass.

## 2. Database tests and seed

Commit: `refactor: rename the user role to viewer in the db package`

- `packages/db/src/schema/access.test.ts`: the "implicit role is refused" test covers both `viewer` and `user`, for an assignment and for an invitation, so the database enum is shown to reject them even if the application checks are bypassed.
- `packages/db/src/seed.ts`: the log line falls back to `viewer`.
- `packages/db/src/seed-admin.ts` and its test: the plain demo account becomes `viewer@hoopers-club.local`, named `Lecteur`, and the seed never stores a role for it. Running the seed twice still changes nothing.
- No schema change and no migration.

Done when: `make db-reset` seeds a `viewer` account and the `packages/db` tests pass.

## 3. Administration and account screens

Commit: `refactor: rename the user role to viewer in the screens`

- `apps/pwa/app/features/access/roles.ts`: `ROLE_LABELS.viewer = 'Lecteur'`.
- `apps/pwa/app/features/account/account-page.tsx`: the base role badge reads `Lecteur`.
- `apps/pwa/app/features/users/users-list.tsx` and `user-page.tsx`: "Chaque compte est au moins « Lecteur »" and "Tous les comptes ont le rôle de base « Lecteur »".
- `apps/pwa/app/features/invitations/invitations-screen.tsx`: the default option and the fallback cell read `Lecteur`.
- Leave "utilisateur" in the messages that mean an account.
- Update the tests that assert those strings (`account-page.test.tsx`, `user-page.test.tsx`, `invitations-screen.test.tsx`, `admin.utilisateurs.test.ts` for `'user:global'`).
- **Test that `viewer` cannot be set from the screens:** the route action tests for giving a role and for sending an invitation return a validation error for `role=viewer` (and `role=user`), and the role chooser and the invitation form never list `Lecteur` as a role to give, only as the "no extra role" default.

Done when: no screen shows `Utilisateur` as a role, and the app tests pass.

## 4. End-to-end tests

Commit: `test: rename the user role to viewer in the end-to-end tests`

- `apps/pwa/e2e/support/fixtures.ts`: the default account label becomes `viewer`, along with the demo address it signs in with.
- Update the Playwright assertions that read `Utilisateur` as a role.
- A scoped manager and a global manager see no `Lecteur` option in the role chooser of the users screen.

Done when: `make test-e2e` passes.

## 5. Documentation

Commit: `docs: rename the user role to viewer`

- `documentation/kickoff.md`: ranks and stored roles (`viewer` is implicit and cannot be assigned), the Viewing and Rights by role sections, the "at least `viewer`" limitation, the Media `minRole` default (`viewer`), and "plain user" in the invitation paragraph. Keep "user" where it means an account.
- `README.md`: the demo accounts table (`viewer@hoopers-club.local`, "Viewer (no extra role)") and "Every account is at least a `viewer`".
- `documentation/roadmap.md`: add this plan and fix the sentences that call the base role `user`.
- `documentation/plans/index.md` marked done at the end, and a "Deviations and findings" section added to this plan.

Done when: `grep -rniE "\buser\b" README.md documentation/kickoff.md documentation/roadmap.md` only finds the account meaning.

## 6. Plans index

Commit: `docs: add plan 005 — Rename the user role to viewer`, the first commit on the branch, before the implementation commits.

- `documentation/plans/index.md` lists this plan.

## Order and dependencies

1 → 2 → 3 → 4 → 5. The type change in section 1 breaks compilation elsewhere until section 3 is done, so the commits are only green together at the end of section 3. Section 4 needs 2 and 3.

## Verification before finishing

- `make check` and `make test-e2e` pass.
- `make db-reset`, `make dev`: sign in as `viewer@hoopers-club.local`, check "Lecteur" on `/compte` and that `/admin` is still refused; invite someone with no role and check "Lecteur" in the invitation list.
- A last search for the old name: `grep -rnE "'user'|Utilisateur\b" apps packages --include=*.ts --include=*.tsx` finds only account meanings.

## Risks and points to confirm

- **Points to confirm:** the identifier `viewer`; the French label `Lecteur` (alternatives: `Visiteur`, which clashes with the `public` visitor, or `Spectateur`); renaming the demo account; leaving plans 001 to 004 untouched.
- **No data migration.** Because the role is implicit, no stored value changes. Any future plan that stores a role as text (for example `minRole` on pages, posts or images) must use `viewer`; the kickoff's media `minRole` default is changed here before that plan is written.
- **Compile-wide rename.** `Role` is a union, so TypeScript flags every missed literal, but strings in tests and French copy are not typed. The final search covers them.
- **Word clash.** `user` stays as the name of the account (`userId`, the `user` table). This plan removes the confusion for the role, not for the account.

## Deviations and findings

Recorded while implementing, so that the plan and the code agree.

- **A real gap, found by the new test (section 1):** `assignRole` did not refuse an implicit role. A forged `viewer` assignment passed the rules and was only stopped by the database enum, as an uncaught query error instead of an `AccessError`. `checkAssignment` in `rules.ts` now answers `invalid_assignment` for any role outside `ASSIGNABLE_ROLES`, for assigning, revoking and inviting. The route actions were already safe because they validate with `assignmentSchema`.
- **Tests added:** `ASSIGNABLE_ROLES` excludes `viewer` and `public`; the assignment and invitation schemas refuse `viewer` and `user`; `canAssign`, `canRevoke` and `canInvite` refuse `viewer`; `assignRole` and `createInvitation` refuse it before writing; the database enum rejects `viewer`, `user` and `public` for an assignment and an invitation; both route actions return 400 for `viewer:global`, `viewer:<scope>` and `user:global`; an end-to-end forged request gets a 400 and no role is stored.
- **Roadmap (section 5):** this plan is inserted as 005 and the following plans are renumbered 006 to 013. Nothing else referred to those numbers.
