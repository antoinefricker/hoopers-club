# Plan 002 — Authentication

Status: implemented, waiting for review of the pull request

Source: `documentation/kickoff.md` (Technical stack: Authentication and Transactional email; Access module: Features) and `documentation/roadmap.md` (plans 002 and 003).

## Goal

Let the seeded account sign in with Google, a one-time password sent by email, or email and password, reset its password by email, reach a protected page and sign out. At the end, the sign-in flows work locally (with Mailpit), a protected route redirects visitors to the login page and brings them back after signing in, and nobody can create an account: open sign-up is closed until invitations arrive in plan 003.

## Out of scope

- Roles, scopes, role assignments and invitations (plan 003). Until then every signed-in user is a plain user, and nothing is gated by rank.
- The admin area, user management, and editing account information or changing the password from the account page (plan 003). Only the reset-by-email flow is delivered here.
- Pages, posts, menus, media and push notifications.
- Deployment, real Scaleway email delivery and the production Google OAuth client (infrastructure plan). Locally, mail goes to Mailpit.
- Sentry, `pino` and security headers (hardening plan). Rate limiting on authentication routes is in scope.

## Conventions used throughout

- Better Auth only handles identity and sessions. It lives in `apps/pwa/app/lib/` and is never imported by `packages/core`. Roles will stay in our own tables (plan 003).
- Route loaders and actions stay thin: they call `auth.server.ts` helpers and render.
- All user-facing strings are French: forms, errors, emails. Code, identifiers, comments, commit messages and documentation are English.
- Exact library versions (`better-auth`, `@react-email/*`, `nodemailer`) are chosen at implementation time and checked against their current documentation.
- Each top-level section below is one commit, except the last, which is documentation only.

## Decisions taken in this plan

- Sign-up is closed in every flow: `emailAndPassword.disableSignUp`, the `emailOTP` `disableSignUp` option and the Google provider's sign-up switch are all on.
- Email verification is not required, because accounts only come from the seed or, later, from invitations (which prove the address by being delivered to it).
- Passwords: minimum 12 characters, maximum 128. Reset links expire after one hour.
- One-time passwords: 6 digits, valid 5 minutes, limited attempts per code.
- Sessions are cookie sessions in the database, valid 30 days with a rolling refresh. Cookies are `httpOnly`, `sameSite=lax`, and `secure` in production.
- Rate limits are stored in the database (a `rateLimit` table), so they hold across several replicas and restarts.
- The first account is created by `make db-seed` from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. The seed is idempotent.

## 1. Dependencies and environment

Commit: `chore: add authentication dependencies and environment variables`

- Add `better-auth`, `nodemailer`, `@react-email/components` and `@react-email/render` to `apps/pwa`, and `better-auth` to `packages/db` (the seed hashes the password with the library's own helper, so the hash format matches).
- New variables, validated in `apps/pwa/app/lib/env.server.ts`: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (optional, both or neither: the Google button is hidden when they are missing), `MAIL_FROM` (default for local: a `no-reply` address on a placeholder domain). `SESSION_SECRET` becomes Better Auth's `secret`. `APP_URL` becomes `baseURL`.
- New seed variables `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`, read by `packages/db` only.
- `.env.example` documents all of them, with working local values for the seed account. `turbo.json` `globalPassThroughEnv` and the CI env list are extended.
- Unit tests for the environment validation (both Google variables or none, mail sender is an address).

Done when: `pnpm lint`, `pnpm typecheck` and `pnpm test` pass and the app refuses to start with a half-configured Google client.

## 2. Database schema

Commit: `feat: add better auth schema and migration`

- Generate the Drizzle schema with the Better Auth CLI for the configured plugins and write it in `packages/db/src/schema/auth.ts`: `user`, `session`, `account`, `verification` and `rateLimit`. Table and column names follow the project's snake_case convention if the adapter's mapping allows it, otherwise the library's names are kept and the choice is recorded here.
- Export the schema from `src/schema/index.ts` and generate the migration with `make db-generate`.
- Create `documentation/database-diagram.mermaid` with these tables, and display it to the user for review (guideline).

Done when: `make db-reset` applies the migration to a clean database and the diagram matches the generated schema.

## 3. Mail sending and email templates

Commit: `feat: add mail sending and french email templates`

- `app/lib/mail.server.ts`: a Nodemailer SMTP transport reading `SMTP_HOST` and `SMTP_PORT`, with a `sendMail({ to, subject, react })` helper that renders the React Email template to HTML and a plain-text alternative. Credentials for Scaleway are added in the infrastructure plan, so the transport accepts optional `SMTP_USER` and `SMTP_PASSWORD`.
- `app/emails/`: a shared layout and two French templates, one-time password (sign-in) and password reset.
- Unit tests: the rendered output contains the code or the link, is French, and the helper passes the right envelope to a stubbed transport.

Done when: a script-free unit test renders both templates and the stubbed transport receives the expected message.

## 4. Better Auth server and client

Commit: `feat: add better auth server, client and route handler`

- `app/lib/auth.server.ts`: `betterAuth` with the Drizzle adapter on the existing connection, `baseURL`, `secret`, `trustedOrigins`, `emailAndPassword` (sign-up disabled, length rules, reset email, sessions revoked on reset), `emailOTP` (sign-up disabled, 6 digits, 5 minutes, limited attempts, sends through `mail.server.ts`), the optional Google provider (sign-up disabled) and the session and cookie settings from the decisions above.
- Rate limits stored in the database, with stricter custom rules on `/sign-in/email`, the one-time password request and verification, and the password reset request.
- `app/routes/api.auth.$.ts` delegating loader and action to `auth.handler`, and `app/lib/auth.client.ts` for the browser.
- `app/lib/session.server.ts`: `getUser(request)` and `requireUser(request)`, which redirects to `/auth/login?redirectTo=<path>` when there is no session.
- A `safeRedirect` helper accepting only same-origin relative paths (prevents open redirects). Unit tests for it, including `//evil.example`, `/\evil.example` and absolute URLs.

Done when: `GET /api/auth/get-session` answers with no session, and `safeRedirect` tests pass.

## 5. Seed

Commit: `feat: seed the first admin account`

- `packages/db/src/seed.ts` creates the user (`emailVerified` true) and its credential account with a password hashed by Better Auth's helper, from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. Running it twice changes nothing. It refuses to run when `NODE_ENV` is `production` and the password is still the local default.
- A test that the seed is idempotent, run against Postgres through the existing `db` test setup (skipped when `DATABASE_URL` is not set, covered by the end-to-end job in CI).
- `README.md` documents the seed account, and the Makefile `db-seed` description is checked (guideline: documentation updated in the same commit).

Done when: `make db-reset` twice leaves exactly one user, and the seeded credentials sign in through `/api/auth/sign-in/email`.

## 6. Authentication routes and pages

Commit: `feat: add login, password reset and account pages`

- `auth.login.tsx`: three ways to sign in on one page (password, one-time password by email, Google when configured), French labels and errors, `redirectTo` honoured through `safeRedirect`. Signed-in visitors are redirected away from it.
- `auth.reset-password.tsx`: request form (always answers "if the address exists, an email was sent", to avoid revealing which addresses have an account) and the new-password form reached from the emailed link.
- `auth.logout.ts`: a POST-only resource route that ends the session.
- `compte.tsx`: a minimal protected account page showing the signed-in email and a sign-out button. It exists to prove the guard and is extended in plan 003.
- shadcn/ui components added as needed (Input, Label, Tabs, Card, Alert), with accessible labels and error messages.
- Component and route tests with React Testing Library for the forms (validation messages in French, error display, redirect handling).

Done when: with Mailpit running, each flow can be walked through by hand in `make dev`.

## 7. Worker job: purge expired data

Commit: `feat: purge expired sessions and verifications in the worker`

- A pg-boss job in `apps/worker` running daily that deletes expired rows from `session` and `verification` and logs how many were removed.
- A unit test on the deletion query against a stubbed or real database, following the pattern of the heartbeat job.

Done when: the job runs on schedule in `make dev` and removes seeded expired rows in the test.

## 8. End-to-end tests and CI

Commits: `test: add authentication end-to-end tests` and `ci: run mailpit and seed in the end-to-end job`

- Playwright tests in `apps/pwa/e2e` reading one-time passwords and reset links from the Mailpit HTTP API: sign in with a password, sign in with a one-time password, reset the password and sign in with the new one, a wrong password and a wrong code show French errors, a protected page redirects to the login page and returns to it after signing in, sign-out ends the session, and every sign-up path is refused.
- A test that the one-time password request answers the same way for an unknown address.
- `.github/workflows/ci.yml`: add a Mailpit service container to the `e2e` job, run `db:seed` after `db:migrate`, and pass the seed variables.
- The Google flow is not automated (it needs a real Google account). A test only checks that the button is absent when the client is not configured.

Done when: `make test-e2e` passes locally and the `e2e` job is green on the pull request.

## 9. Documentation

Commit: `docs: document authentication`

- `README.md`: the seed account, the Google client setup for local development, and how to read emails in Mailpit.
- `documentation/kickoff.md`: record the decisions above that refine it (sign-up closed, no email verification, password and one-time password rules, database-backed rate limits, the purge job) in the Access section, and update the file tree if it changed.
- `documentation/plans/index.md` status for this plan, and `documentation/roadmap.md` "Implemented" column when the plan is done.

Done when: a new developer can sign in locally from the README alone.

## 10. Plans index

Commit: included in the plan commit (`docs: add plan 002 — Authentication`), before the implementation commits.

- `documentation/plans/index.md` lists this plan.

## Order and dependencies

1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9. Section 4 needs the schema (2) and mail (3). Section 5 needs the schema and the library choice from 4. Section 6 needs 4, and section 8 needs 3, 5 and 6. Section 7 only needs 2 and can be moved earlier.

## Verification before finishing

- `make db-reset`, `make dev`, then sign in by each method (Google excepted unless a client is configured).
- `make check` and `make test-e2e` pass.
- CI is green, including the end-to-end job with Mailpit.
- `pnpm lint` before every commit.
- The database diagram was shown and reviewed.

## Deviations and findings

Recorded while implementing, so that the plan and the code agree.

- **Email package (section 1):** `react-email`, the unified package, replaces `@react-email/components` and `@react-email/render`. The old package is no longer supported on npm and pulls deprecated sub-packages; the new one exports the components and `render`.
- **Schema (section 2):** timestamps are stored with their time zone, and index names are snake_case (`session_user_id_idx`). The Better Auth generator already produced snake_case columns. The migration is named `0001_auth`.
- **Mail (section 3):** `SMTP_USER` and `SMTP_PASSWORD` are optional and must be set together, ready for Scaleway Transactional Email.
- **Server (section 4):** authentication emails are sent in the background, so that the response time does not reveal whether an address has an account. Only sign-in one-time passwords send an email; password reset uses a link.
- **Seed (section 5):** outside production the seed falls back to the local account when the variables are missing, which keeps a `.env` created before this plan working. `seedAdmin` is exported as `@hoopers-club/db/seed-admin` so that the end-to-end tests reuse it, and the db package loads the repository `.env` in its tests.
- **Pages (section 6):** the forms call the browser auth client rather than server actions. French error messages live in `features/auth/auth-errors.ts`. After signing in, the default destination is `/compte`.
- **Worker (section 7):** the job also purges stale `rate_limit` rows (older than one hour), which would otherwise grow forever. The schedule uses `missed: 'once'` so a restart after downtime still purges. The worker gained a Vitest setup and a direct `drizzle-orm` dependency.
- **Tests and CI (section 8):** each end-to-end test signs in with its own throwaway account, and the Playwright config loads `.env` and sets `APP_URL` to the test port (Better Auth rejects a browser origin that differs from it). The CI environment list was not extended in section 1, since nothing needed it yet. It was extended here with `MAILPIT_URL`, together with the Turborepo pass-through list.
- **Finding: rate limits and the client address.** Better Auth rate limits only in production, and tells clients apart by the first address of `X-Forwarded-For`. Without that header every visitor shares one counter per route. Because the header is trusted as received, the reverse proxy must overwrite it. This is a requirement for the infrastructure plan, and it is recorded in the kickoff.

## Risks and points to confirm

- Better Auth moves quickly: option names (`disableSignUp` on each flow, the Google provider's sign-up switch, rate limit rules, cookie settings) and the schema generator output are checked against the current documentation at implementation time, and the version is pinned.
- Better Auth with React Router 8 framework mode: the documented integration is a resource route delegating to `auth.handler`. Confirm it works with the SSR build used by Playwright before relying on it.
- Linking the Google account to the seeded user relies on Better Auth's implicit linking by verified email. This is safe with Google, which verifies addresses, but it must not be extended to a provider that does not. Confirm the behaviour in a test with a mocked provider if one can be set up cheaply, otherwise by hand.
- Closing sign-up in the one-time password flow must not reveal whether an address has an account: confirm the library sends no distinguishable response, and mask it ourselves otherwise.
- The Google OAuth client needs a Google Cloud project and redirect URLs. Local development uses `http://localhost:5173`; the production and staging redirect URLs are created in the infrastructure plan.
- Using `SESSION_SECRET` as Better Auth's `secret` keeps the existing variable name, but its length rule (32 characters) must match what the library requires.
- Rate limits stored in the database add a write per authentication request. This is acceptable for a club-sized site; revisit if it is not.
- The seed hashes the password with the library's helper imported into `packages/db`, which adds a dependency there. If this feels wrong at implementation time, the seed can call the auth instance of `apps/pwa` instead, at the cost of coupling the seed to the app.
