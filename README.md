# HoopersClub

CMS for a basketball club's website: pages, posts, menus, media, a layout block editor and an administration area. Accounts are invite-only and the product is French only.

## Getting started

Prerequisites:

- Node.js 24 (see `.nvmrc`)
- pnpm, through Corepack: `corepack enable`
- Docker, for the local Postgres, Mailpit and object storage
- Google Chrome, for the end-to-end tests

```bash
make setup
```

```bash
make dev
```

`make setup` installs the dependencies, creates `.env` from `.env.example` (an existing `.env` is never overwritten), starts the local services, then applies the migrations and the seed. `make dev` starts the services if they are not running, then runs the web app and the worker in watch mode.

### Local services and ports

The ports below are the defaults of `.env.example`. They avoid the usual 5432, 1025, 8025 and 9000 so the project can run next to other ones; change them in `.env` if needed.

| Service            | URL or address          | Setting           |
| ------------------ | ----------------------- | ----------------- |
| Web app (dev)      | `http://localhost:5173` | next free port    |
| PostgreSQL         | `localhost:5434`        | `POSTGRES_PORT`   |
| Mailpit SMTP       | `localhost:1026`        | `SMTP_PORT`       |
| Mailpit web UI     | `http://localhost:8026` | `MAILPIT_UI_PORT` |
| Object storage     | `http://localhost:9004` | `S3_PORT`         |
| Web app (e2e runs) | `http://localhost:5273` | `E2E_PORT`        |

If port 5173 is taken, Vite picks the next free one and prints it.

### First account

`make db-seed` (run by `make setup` and `make db-reset`) creates the first account from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. Without them, outside production, it uses the local account `admin@hoopers-club.local` with the password `hoopers-club`. The password needs 12 to 128 characters. The account is given the global `admin` role, which an account created by an earlier version of the seed also gets on the next run. Running the seed again changes nothing, and never resets a password. In production both variables are required and the local password is refused.

Outside production the seed also creates one demo account per other level, to try the access rules by hand. They all use the password `hoopers-club` and are never created in production, where that password would be public.

| Account                      | Role                   |
| ---------------------------- | ---------------------- |
| `admin@hoopers-club.local`   | Admin (global)         |
| `manager@hoopers-club.local` | Manager (global)       |
| `editor@hoopers-club.local`  | Editor (global)        |
| `member@hoopers-club.local`  | Member (global)        |
| `viewer@hoopers-club.local`  | Viewer (no extra role) |

The demo content adds accounts with a role on one scope (a team): three staff accounts, four parents and twelve players, all with the demo password. It also adds pending invitations (a coach, six parents and eighteen players) and one expired invitation:

| Account                            | Role                                                |
| ---------------------------------- | --------------------------------------------------- |
| `coach-sm1@hoopers-club.local`     | Editor on the scope `2026-sm1`                      |
| `coach-sf1@hoopers-club.local`     | Editor on the scope `2026-sf1`                      |
| `resp-jeunes@hoopers-club.local`   | Manager on the scope `2026-u13-m`                   |
| `nouveau-coach@hoopers-club.local` | Pending invitation (editor on `2026-u13-m`, member) |
| `ancien-coach@hoopers-club.local`  | Expired invitation (editor on `2026-sf1`)           |
| `parent-01` to `parent-04@…`       | Member on the scope `2026-u13-m`                    |
| `joueur-01` to `joueur-06@…`       | Member on the scope `2026-sf1`                      |
| `joueur-16` to `joueur-21@…`       | Member on the scope `2026-sm1`                      |
| `parent-05` to `parent-10@…`       | Pending invitations (member on `2026-u13-m`)        |
| `joueur-07` to `joueur-15@…`       | Pending invitations (member on `2026-sf1`)          |
| `joueur-22` to `joueur-30@…`       | Pending invitations (member on `2026-sm1`)          |

An existing local database keeps the passwords it already has: run `make db-reset` to get these ones.

### Demo content

Outside production, `make db-seed` also imports a demo club (plan 016) from `packages/seed/data`: four scopes, a media library, 17 pages that cover every publication status, scope mode and restricted role, 8 posts with their categories and tags, the header, the two menus, a redirect and the invitations above. It is meant to present the site, and it is the reference data of the end-to-end tests, which only read it (`apps/pwa/e2e/support/demo.ts` names it).

- The import goes through the domain modules of `packages/core`, as the first admin, and checks every file before it writes anything. It never overwrites: when the site already has a page, it stops and says so. Run `make db-reset` to start over. It refuses to run when `NODE_ENV` is `production`.
- To change the demo, edit it in the administration, then run `make db-export-seed` and review `git diff packages/seed/data`. The export rewrites the whole folder: JSON for the structure, one Markdown file per text block, and the original images. References are by name (a scope by its name, an image by its file, a page by its path), never by id, and the base accounts are left out.
- The pending invitation expires 7 days after the import: reset the database shortly before a presentation. The expired one is created in the past and stays expired.

### Signing in locally

Open `/auth/connexion` and sign in with the first account, either with its password or with a code sent by email. Sign-up is closed: other accounts are created by invitation (see below).

- **Object storage:** the media library stores images in an S3-compatible service, [SeaweedFS](https://github.com/seaweedfs/seaweedfs) locally and Scaleway Object Storage in production. `make services-up` starts it and an `s3-init` container creates the buckets `hoopers-public` (anonymous read) and `hoopers-private`, then stays idle so that `make services-up` can run again and again. The local access keys are fixed in `docker/seaweedfs/s3.json` and mirrored in `.env.example`; they protect nothing. Use real keys anywhere else.
- **Media library:** editors and above manage images at `/admin/medias` (upload, alternative text, who can see each image). Every image is served at `/medias/:id/:variant`, which redirects public images to the CDN and restricted ones to a short-lived signed URL. See [the media routes](documentation/media-routes.md).
- **Emails:** Mailpit catches every email the app sends (one-time codes, password reset links). Read them at `http://localhost:8026` (see the ports table).
- **Password reset:** `/auth/reinitialiser-mot-de-passe` sends a link by email. Resetting the password of the seeded account changes it, so run `make db-reset` to get the local password back.
- **Account page:** `/compte` shows the signed-in account and its roles, and lets you change your name, your email address (two confirmations by email: one from each address) and your password. Visiting it without a session redirects to the login page, which brings you back after signing in. Editors and above (anyone who can enter the administration) are sent to `/admin/compte`, the same page inside the administration menu.

#### Roles, scopes and invitations

Every account is at least a `viewer`. The roles above it, from the most to the least powerful, are:

| Role      | What it can do                                                               |
| --------- | ---------------------------------------------------------------------------- |
| `admin`   | Everything, always global: scopes, users, invitations and, later, settings   |
| `manager` | Manages users and invitations (and, later, publishes content) in its scope   |
| `editor`  | Creates and edits content (later plans) in its scope                         |
| `member`  | Takes part in the club's life (later plans); no access to the administration |

A **scope** is a named group of content, created by an admin. It has a label, the text shown everywhere (`Équipe Jeunes`), and an identifier, a slug made from it (`equipe-jeunes`) that can be changed; both are unique. A `manager`, `editor` or `member` can be global or limited to one scope, and a manager can only give roles inside their own scopes.

The administration lives at `/admin` (for `editor` and above; the navigation shows what your role allows):

- **Utilisateurs** (`/admin/utilisateurs`): search, give or take back roles, and (admin only) delete an account.
- **Invitations** (`/admin/invitations`): invite an address with any number of roles, each on a scope or global, and edit them until the invitation is accepted. The link is valid 7 days and works once.
- **Périmètres** (`/admin/perimetres`, admin only): create, rename and delete scopes, with their label and their identifier.
- **Bannière** (`/admin/entete`, admin only): the title, the colours and the banner and logo of the header of the public site, with a live preview.
- **Menus** (`/admin/menus`, global managers and admins): the main menu in the header and the footer menu, as a tree of at most two levels whose items point to a page, an address or a built-in page. A visitor only sees the items they could follow. See [the menus](documentation/menus.md).

To invite someone locally, sign in as the first account, open **Invitations**, enter an address and one or more roles, then open the email in Mailpit and follow its link. The invitee chooses a name and a password and is signed in.

#### Google sign-in

The Google button only appears when a Google OAuth client is configured. It is optional locally.

1. In the [Google Cloud console](https://console.cloud.google.com/apis/credentials), create an OAuth client of type "Web application".
2. Add the authorized redirect URI `http://localhost:5173/api/auth/callback/google` (use the port shown by `make dev` if Vite picked another one, and set `APP_URL` in `.env` to the same address).
3. Put the client ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then restart `make dev`.

Google only signs in an account that already exists: it is linked to the account with the same email address.

## Makefile

The Makefile is the go-to entry point for everyday tasks. Running `make` with no argument prints the list below. Targets only call `pnpm`, `turbo` or `docker compose`, except `dev-stop`, which uses `pkill`.

| Target           | What it does                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| `help`           | List all targets (default)                                                                                 |
| `install`        | Install the dependencies only                                                                              |
| `setup`          | First-time setup: dependencies, `.env`, services, migrations and seed                                      |
| `dev`            | Start the services if needed, then run the app and the worker in watch mode                                |
| `dev-stop`       | Stop the app and the worker started by `make dev` (the services keep running)                              |
| `services-up`    | Start local Postgres, Mailpit and object storage and wait until they are ready                             |
| `services-down`  | Stop local Postgres, Mailpit and object storage (data is kept)                                             |
| `build`          | Build all apps and packages                                                                                |
| `start`          | Build, then run the production build of the app and the worker locally                                     |
| `lint`           | Run ESLint on every package                                                                                |
| `format`         | Format all files with Prettier                                                                             |
| `typecheck`      | Run the TypeScript check on every package                                                                  |
| `test`           | Run unit and component tests (Vitest)                                                                      |
| `storybook`      | Run Storybook (the block views and editors) on http://localhost:6006                                       |
| `test-e2e`       | Run end-to-end tests (Playwright, uses the installed Chrome); starts the services                          |
| `plays-figures`  | Recapture the plays glossary figures from the running app (run `make dev` first); saves nothing            |
| `check`          | Run `lint`, `typecheck` and `test`: run before committing                                                  |
| `db-generate`    | Generate a migration from schema changes; update `documentation/database-diagram.mermaid` at the same time |
| `db-migrate`     | Apply migrations to the local database                                                                     |
| `db-seed`        | Create the first accounts, then the demo content, in the local database (see First account)                |
| `db-export-seed` | Export the local database to the demo files in `packages/seed/data`                                        |
| `db-reset`       | Delete the local database and its data, then migrate and seed again                                        |
| `db-studio`      | Open Drizzle Studio on the local database                                                                  |
| `clean`          | Remove build output, test reports and caches (keeps dependencies and `.env`)                               |

Pass extra arguments to a script with `ARGS`, for example `make db-generate ARGS="--custom --name=seed"`.

The `db-*` targets and `test-e2e` start the local services first when they are not running. Deployment is handled by CI, so there are no deploy targets.

## Layouts and Storybook

A page or a post carries a layout: an ordered list of blocks (text, separator, image gallery) that an editor changes inside the content form. The data model, the save protocol and how to add a block type are in [documentation/layouts.md](documentation/layouts.md).

`make storybook` shows the layout blocks in their view and edit states, with sample data and no database: each block type, `LayoutView`, and `LayoutEditor` with a locked block and with a conflict message. Stories sit next to their components (`*.stories.tsx`). Storybook uses its own Vite config in `apps/pwa/.storybook/`, so the React Router plugin is not loaded, and it sends no usage data. CI runs `pnpm --filter @hoopers-club/pwa storybook:build`, so a story that stops compiling fails the build.

## Pages

The site is a tree of pages up to three levels deep (`/club/equipes/u13`), edited in `/admin/pages`. Each page has a title, an address that follows its parent, a layout of blocks, publication dates, a scope, a minimum role to read it and SEO fields; an old address redirects when a published page is renamed or moved. An editor can see a draft on its public address with a banner, everyone else gets a 404. The home page is the page with an empty address; until one exists, `/` shows a placeholder. An admin chooses which block types each content type accepts in `/admin/types-de-blocs`. The reference is [documentation/pages.md](documentation/pages.md).

## Posts

Posts are chronological articles, edited in `/admin/articles` from the editor role up. Each has a title, an address, an optional excerpt, up to 3 categories and 10 tags, a layout of blocks, publication dates, a scope, a minimum role to read it and SEO fields. Global managers manage the categories and tags in `/admin/categories`. The public blog is at `/blog`, filtered with `?categorie=` and `?etiquette=`, and a post is at `/blog/:slug`; the posts also feed `/rss.xml` and `/sitemap.xml`. The reference is [documentation/posts.md](documentation/posts.md).

## Site header

The public pages share a header: a title, a colour (the text turns white or black by itself to stay readable, unless an admin picks its colour) and two optional public images from the library, a banner and a logo. An admin sets them in `/admin/entete`; the site title also appears in the tab title of the public pages. The reference is [documentation/site.md](documentation/site.md).

## Documentation

- [Documentation index](documentation/index.md)
- [Pages](documentation/pages.md)
- [Posts](documentation/posts.md)
- [Layouts](documentation/layouts.md)
- [Media routes](documentation/media-routes.md)
- [Implementation plans](documentation/plans/index.md)
