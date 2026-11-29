# HoopersClub

CMS for a basketball club's website: pages, posts, menus, media, a layout block editor and an administration area. Accounts are invite-only and the product is French only.

## Getting started

Prerequisites:

- Node.js 24 (see `.nvmrc`)
- pnpm, through Corepack: `corepack enable`
- Docker, for the local Postgres and Mailpit
- Google Chrome, for the end-to-end tests

```bash
make setup
```

```bash
make dev
```

`make setup` installs the dependencies, creates `.env` from `.env.example` (an existing `.env` is never overwritten), starts the local services, then applies the migrations and the seed. `make dev` starts the services if they are not running, then runs the web app and the worker in watch mode.

### Local services and ports

The ports below are the defaults of `.env.example`. They avoid the usual 5432, 1025 and 8025 so the project can run next to other ones; change them in `.env` if needed.

| Service            | URL or address          | Setting           |
| ------------------ | ----------------------- | ----------------- |
| Web app (dev)      | `http://localhost:5173` | next free port    |
| PostgreSQL         | `localhost:5434`        | `POSTGRES_PORT`   |
| Mailpit SMTP       | `localhost:1026`        | `SMTP_PORT`       |
| Mailpit web UI     | `http://localhost:8026` | `MAILPIT_UI_PORT` |
| Web app (e2e runs) | `http://localhost:5273` | `E2E_PORT`        |

If port 5173 is taken, Vite picks the next free one and prints it.

### First account

`make db-seed` (run by `make setup` and `make db-reset`) creates the first account from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. Without them, outside production, it uses the local account `admin@hoopers-club.local` with the password `change-me-local-password`. The password needs 12 to 128 characters. Running the seed again changes nothing, and never resets a password. In production both variables are required and the local password is refused.

## Makefile

The Makefile is the go-to entry point for everyday tasks. Running `make` with no argument prints the list below. Targets only call `pnpm`, `turbo` or `docker compose`.

| Target          | What it does                                                                                               |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| `help`          | List all targets (default)                                                                                 |
| `setup`         | First-time setup: dependencies, `.env`, services, migrations and seed                                      |
| `dev`           | Start the services if needed, then run the app and the worker in watch mode                                |
| `services-up`   | Start local Postgres and Mailpit and wait until they are healthy                                           |
| `services-down` | Stop local Postgres and Mailpit (data is kept)                                                             |
| `build`         | Build all apps and packages                                                                                |
| `start`         | Build, then run the production build of the app and the worker locally                                     |
| `lint`          | Run ESLint on every package                                                                                |
| `format`        | Format all files with Prettier                                                                             |
| `typecheck`     | Run the TypeScript check on every package                                                                  |
| `test`          | Run unit and component tests (Vitest)                                                                      |
| `test-e2e`      | Run end-to-end tests (Playwright, uses the installed Chrome); starts the services                          |
| `check`         | Run `lint`, `typecheck` and `test`: run before committing                                                  |
| `db-generate`   | Generate a migration from schema changes; update `documentation/database-diagram.mermaid` at the same time |
| `db-migrate`    | Apply migrations to the local database                                                                     |
| `db-seed`       | Create the first account in the local database (see First account)                                         |
| `db-reset`      | Delete the local database and its data, then migrate and seed again                                        |
| `db-studio`     | Open Drizzle Studio on the local database                                                                  |
| `clean`         | Remove build output, test reports and caches (keeps dependencies and `.env`)                               |

Pass extra arguments to a script with `ARGS`, for example `make db-generate ARGS="--custom --name=seed"`.

The `db-*` targets and `test-e2e` start the local services first when they are not running. Deployment is handled by CI, so there are no deploy targets.

## Documentation

- [Documentation index](documentation/index.md)
- [Implementation plans](documentation/plans/index.md)
