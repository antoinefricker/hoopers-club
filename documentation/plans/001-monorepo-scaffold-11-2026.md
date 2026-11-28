# Plan 001 — Monorepo scaffold

Status: draft, waiting for review

Source: `documentation/kickoff.md` (Technical stack, File tree, Makefile).

## Goal

Create a working, empty-but-wired monorepo so that every later plan (database schema, authentication, content modules) only adds features. At the end, a developer can clone the repository, run `make setup` and `make dev`, and get a running French web app, a running worker, a local Postgres and Mailpit, with lint, typecheck, unit tests, one end-to-end test and CI all passing.

## Out of scope

- Database schema, migrations content and `database-diagram.mermaid` content (plan 002).
- Authentication, invitations, roles and scopes (plan 003 and after).
- Layouts, pages, posts, menus, media and push notification features.
- Storybook (introduced with the first layout blocks).
- Dockerfiles, OpenTofu and deployment to Scaleway.
- Sentry and pino logging (added when there is something to monitor).

## Conventions used throughout

- Package scope: `@hoopers-club/*` (`@hoopers-club/pwa`, `@hoopers-club/worker`, `@hoopers-club/db`, `@hoopers-club/core`, `@hoopers-club/config`).
- Package manager: pnpm, pinned through the `packageManager` field. Node: current LTS, pinned in `.nvmrc`. Exact versions are chosen at implementation time and checked against the current documentation of each tool.
- All UI strings are French. Code, identifiers, comments, commit messages and documentation are English.
- Each top-level section below is one commit.

## 1. Workspace skeleton

Commit: `chore: add pnpm and turborepo workspace`

- Root `package.json` (private, `packageManager`, `engines`), `pnpm-workspace.yaml` (`apps/*`, `packages/*`), `turbo.json` with `build`, `dev`, `lint`, `typecheck` and `test` pipelines.
- `.nvmrc`, `.gitignore`, `.editorconfig`.
- Empty folders created by later sections: `apps/`, `packages/`, `infra/` (with a `.gitkeep`).
- A short `README.md` with the project description and a "Makefile" section placeholder (filled in section 10).

Done when: `pnpm install` succeeds and `pnpm turbo run build` runs with no packages.

## 2. Shared configuration package

Commit: `chore: add shared config package`

- `packages/config` exporting a base `tsconfig`, an ESLint flat config (TypeScript, React, import ordering) and a Prettier config.
- Root `lint`, `format` and `typecheck` scripts wired through Turborepo.

Done when: `pnpm lint` and `pnpm typecheck` pass on the (still empty) workspace and Prettier formats a sample file.

## 3. Git hooks and commit conventions

Commit: `chore: add husky, lint-staged and commitlint`

- Husky `pre-commit` running lint-staged (Prettier and ESLint on staged files) and `commit-msg` running commitlint with the conventional commits preset.
- `commitlint.config.*` and lint-staged configuration.

Done when: a commit with a non-conventional message is rejected and a badly formatted staged file is fixed or rejected.

## 4. Local services

Commit: `chore: add docker compose services and env example`

- `docker-compose.yml` with PostgreSQL 17 (named volume, health check) and Mailpit.
- `.env.example` listing every variable the apps will read: `DATABASE_URL`, `SMTP_HOST`, `SMTP_PORT`, `APP_URL`, `SESSION_SECRET` placeholder.

Done when: `docker compose up -d` starts both services and the Postgres health check passes.

## 5. Database package (stub)

Commit: `feat: add db package with drizzle setup`

- `packages/db` with Drizzle ORM, `drizzle-kit` configuration, a connection helper reading a Zod-validated `DATABASE_URL`, an empty schema entry point and an empty `migrations/` folder.
- Scripts: `db:generate`, `db:migrate`, `db:seed` (no-op for now), `db:studio`.
- One unit test that the connection helper rejects an invalid URL.

Done when: `pnpm --filter @hoopers-club/db db:migrate` runs against the local Postgres without error.

## 6. Core package (stub)

Commit: `feat: add core package skeleton`

- `packages/core` with the folder layout from the kickoff (`access/`, `pages/`, `posts/`, `menus/`, `media/`, `push/`, `ffbb/`, each with `queries.server.ts`, `mutations.server.ts`, `schemas.ts`, `types.ts`), initially empty modules.
- The design rule written in a `README.md` inside the package: modules never touch `Request` or `Response`.
- A lint rule (or test) that fails if `packages/core` imports from `apps/*` or from a web framework.

Done when: the package builds, is importable from `pwa` and `worker`, and the import-boundary check passes.

## 7. PWA application

Commit: `feat: add react router app with tailwind and shadcn`

- `apps/pwa` created from React Router in framework mode (Vite, TypeScript, SSR; version 8, the current release) with file routes from `@react-router/fs-routes`, with the route layout from the kickoff: `_public._index.tsx` (placeholder home page), `healthz.ts` (checks the database and returns 200 with a short JSON body).
- Tailwind CSS v4 and shadcn/ui initialized, with one component (Button) used on the home page.
- `root.tsx` sets `<html lang="fr">`; a shared date helper using `Intl` with `fr-FR` and the `DD/MM/YYYY` format.
- `app/lib/env.server.ts` with Zod-validated environment variables, failing at startup when one is missing.
- A static `public/manifest.webmanifest` with placeholder icons, linked from `root.tsx`. `vite-plugin-pwa` is added with the push feature, together with the service worker: it injects its manifest link into an `index.html`, which an SSR app does not have.

Done when: `pnpm --filter @hoopers-club/pwa dev` serves the home page in French and `/healthz` returns 200 with the local database up.

## 8. Worker application

Commit: `feat: add pg-boss worker`

- `apps/worker` starting pg-boss against `DATABASE_URL`, registering one `heartbeat` job scheduled every minute that logs a line, and shutting down gracefully on `SIGTERM`.
- Uses `@hoopers-club/db` and `@hoopers-club/core`.

Done when: `make dev` shows the heartbeat in the worker output.

## 9. Testing setup

Commit: `test: add vitest and playwright`

- Vitest configured as a workspace project per package, with React Testing Library and MSW available in `apps/pwa`.
- One smoke test per package (env validation in `pwa`, connection helper in `db`, boundary check in `core`).
- Playwright in `apps/pwa/e2e` with one test: the home page loads, shows French text and `/healthz` returns 200.

Done when: `pnpm test` and `pnpm test:e2e` pass locally.

## 10. Makefile and README

Commit: `chore: add makefile and document its targets`

- `Makefile` with the targets listed in the kickoff (Developer entry point): `help` (default), `setup`, `dev`, `services-up`, `services-down`, `build`, `start`, `lint`, `format`, `typecheck`, `test`, `test-e2e`, `check`, `db-generate`, `db-migrate`, `db-seed`, `db-reset`, `db-studio`, `clean`. `storybook`, `infra-plan` and `infra-apply` are left out until their tools exist.
- Every target has a `## description` comment, and targets only call `pnpm`, `turbo` or `docker compose`.
- The `README.md` "Makefile" section lists every target (guideline: documentation updated in the same commit).

Done when: `make` prints the help, `make setup` works on a fresh clone and `make check` passes.

## 11. Continuous integration

Commit: `ci: add github actions workflow`

- `.github/workflows/ci.yml` running on pull requests and pushes to `main`: install with pnpm cache, `lint`, `typecheck`, `test`, `build`, then Playwright against a Postgres service container.
- Turborepo caching enabled.

Done when: the workflow is green on a pull request.

## 12. Plans index

Commit: included in the plan commit (`docs: add plan 001 — Monorepo scaffold`), before the implementation commits.

- `documentation/plans/index.md` listing this plan.

## Order and dependencies

1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11. Sections 5 to 8 need the local services from section 4. Section 10 documents everything built before it, and section 11 runs the commands from section 10.

## Verification before finishing

- `make setup && make dev` on a clean clone.
- `make check` and `make test-e2e` pass.
- CI is green.
- `pnpm lint` run before every commit, as required by the guidelines.

## Risks and points to confirm

- Exact tool versions (Node LTS, pnpm, React Router, Tailwind v4, shadcn/ui, Drizzle, pg-boss) are checked against current documentation at implementation time, since these tools change quickly.
- shadcn/ui initialization differs between React Router and Vite templates; confirm it works in framework mode before relying on it.
- The `healthz` route checks the database, so the CI end-to-end job needs the Postgres service container.
- Decide whether `packages/schemas` stays out for now (the kickoff moved shared schemas into `packages/core`); this plan assumes it stays out.
