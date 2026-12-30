# HoopersClub

## Claude guidelines

The conventions Claude follows in this repository (communication, planning, commits, code quality, Makefile, pull requests, language and database documentation) live in [`CLAUDE.md`](../CLAUDE.md) at the repository root.

## Technical decisions

### Technical stack

| Layer                     | Choice                                                                                                                                                                                                                                                                                                                                                                            | Motivations                                                                                                                                                                                                                                                                                                                                                                                             | Alternatives                                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Hosting                   | Scaleway                                                                                                                                                                                                                                                                                                                                                                          | EU/French provider (GDPR, data sovereignty). Managed Postgres, S3-compatible Object Storage, Transactional Email, Serverless Jobs, Secret Manager and container registry on one platform. Low cost for a club-sized project. The Node server runs as a plain container.                                                                                                                                 | Vercel (US-based, costlier), Clever Cloud / OVH (French), Hetzner + Coolify (cheapest, more ops)                   |
| Monorepo tooling          | Turborepo + pnpm workspaces                                                                                                                                                                                                                                                                                                                                                       | Task caching and `--filter` (already used by the guidelines), strict dependency isolation with pnpm, simple setup for shared packages (`db`, `core`, `config`).                                                                                                                                                                                                                                         | Nx (heavier), plain pnpm workspaces (no caching)                                                                   |
| Formatting + git hooks    | Prettier + ESLint + Husky + lint-staged + commitlint                                                                                                                                                                                                                                                                                                                              | Matches the guidelines: lint and prettier on every edit, `pnpm lint` before commit, conventional commits.                                                                                                                                                                                                                                                                                               | Biome (replaces Prettier + ESLint), Lefthook instead of Husky                                                      |
| PWA                       | React Router v8 in framework mode (the successor to Remix v2) + Vite + TypeScript; a static web manifest, and vite-plugin-pwa for a minimal service worker when push notifications are added (installable plus push; offline support is out of scope, so the service worker only handles push events and pages are never cached, which keeps restricted content out of any cache) | Loaders and actions with nested routes fit a CMS and admin well, SSR for public-site SEO, `meta` exports and resource routes for `sitemap.xml` and RSS, progressive-enhancement forms. Matches the project's original file tree.                                                                                                                                                                        | Next.js App Router (Server Components, but more framework surface), Astro (content-first, React islands for admin) |
| Client-side forms         | React Hook Form + Zod (v4)                                                                                                                                                                                                                                                                                                                                                        | Performant uncontrolled forms, Zod schemas shared between client, route actions and DB inputs.                                                                                                                                                                                                                                                                                                          | TanStack Form, Conform (action first), Valibot                                                                     |
| Client-side data fetching | Route loaders and fetchers; TanStack Query only where needed                                                                                                                                                                                                                                                                                                                      | Loaders cover page data and revalidate after actions. TanStack Query is kept for heavy admin interactivity (drag-and-drop reorder, optimistic updates) and can be dropped if fetchers are enough.                                                                                                                                                                                                       | TanStack Query everywhere, SWR                                                                                     |
| Styling                   | shadcn/ui + Tailwind CSS v4                                                                                                                                                                                                                                                                                                                                                       | Accessible Radix-based components owned in the repo, easy to customize for the admin and blocks.                                                                                                                                                                                                                                                                                                        | Mantine (faster admin screens), Park UI / Ark UI                                                                   |
| Database                  | PostgreSQL 17 (Scaleway Managed Database)                                                                                                                                                                                                                                                                                                                                         | JSONB for layout blocks, `parent_id` plus a stored `path` for the page tree, built-in full-text search, strong relational model for roles, scopes and assignments.                                                                                                                                                                                                                                      | MySQL, SQLite/Turso (too limited for the access model)                                                             |
| ORM                       | Drizzle ORM + drizzle-kit                                                                                                                                                                                                                                                                                                                                                         | Typed, SQL-close, SQL migrations, `drizzle-zod` links DB and validation schemas. Schema can feed `database-diagram.mermaid`.                                                                                                                                                                                                                                                                            | Prisma (larger ecosystem, heavier runtime), Kysely                                                                 |
| Authentication            | Better Auth with the Drizzle adapter; Google OAuth, email one-time password and email + password                                                                                                                                                                                                                                                                                  | Identity and cookie sessions in one self-hosted library; no separate JWT layer. Built-in email verification and password reset; passwords need rate limiting and strength rules. Open sign-up is disabled; invite-only sign-up is handled by an invitations flow on top. Roles, scopes and assignments stay in our own tables, with the evaluation logic in `packages/core/access`, not in the library. | Auth.js, remix-auth (more DIY), Arctic + own sessions, Clerk / WorkOS (hosted, not EU-hosted), Lucia (deprecated)  |
| Media storage             | Scaleway Object Storage (S3) + sharp                                                                                                                                                                                                                                                                                                                                              | Signed uploads for `seoImage` and galleries, image variants, same provider as hosting. A public and a private bucket; restricted images are served through short-lived presigned URLs.                                                                                                                                                                                                                  | Cloudinary, UploadThing                                                                                            |
| Transactional email       | Scaleway Transactional Email + React Email templates (the unified `react-email` package); Mailpit locally                                                                                                                                                                                                                                                                         | Needed for invitations, one-time passwords and password reset. Same provider and EU data; typed React templates.                                                                                                                                                                                                                                                                                        | Resend (best DX), Postmark, Brevo (French)                                                                         |
| Cron / background jobs    | pg-boss in a small worker app                                                                                                                                                                                                                                                                                                                                                     | Postgres-backed queue and scheduler, no Redis to run. Retries and uniqueness for the FFBB sync, expiring OTPs/sessions, scheduled publish/unpublish and sending push notifications. Avoids duplicate runs across replicas, unlike in-process cron.                                                                                                                                                      | Scaleway Serverless Jobs (cron-triggered container), BullMQ (needs Redis)                                          |
| Unit testing / components | Vitest + React Testing Library + MSW                                                                                                                                                                                                                                                                                                                                              | Fast ESM/TypeScript tests; MSW mocks the FFBB API. DB integration tests via Testcontainers or PGlite.                                                                                                                                                                                                                                                                                                   | Jest                                                                                                               |
| Component catalog         | Storybook                                                                                                                                                                                                                                                                                                                                                                         | Documents each layout block type in its view and edit states. Can be introduced once the first blocks exist.                                                                                                                                                                                                                                                                                            | Ladle                                                                                                              |
| E2E testing               | Playwright                                                                                                                                                                                                                                                                                                                                                                        | Multi-browser, traces, strong CI support. Covers login, create page, reorder blocks, publish.                                                                                                                                                                                                                                                                                                           | Cypress                                                                                                            |
| CI testing                | GitHub Actions                                                                                                                                                                                                                                                                                                                                                                    | Lint, typecheck, tests, build and deploy to Scaleway; Turborepo remote cache; Renovate for dependency updates.                                                                                                                                                                                                                                                                                          | GitLab CI                                                                                                          |
| Error monitoring          | Sentry (EU region)                                                                                                                                                                                                                                                                                                                                                                | Mature, source maps, React Router support.                                                                                                                                                                                                                                                                                                                                                              | GlitchTip (self-hosted, Sentry-compatible), Highlight                                                              |

### Supporting choices

| Concern                | Choice                                                                                                     | Notes                                                                                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layout editor          | dnd-kit + a block registry                                                                                 | Blocks stored as JSONB; the registry lets additional modules declare new block types.                                                                                                  |
| Markdown               | Milkdown or MDXEditor (edit), react-markdown + rehype-sanitize (render)                                    | Sanitizing is required because editors author the content.                                                                                                                             |
| RSS                    | `feed` package in a resource route                                                                         | One feed per category plus a global feed.                                                                                                                                              |
| FFBB integration       | Scheduled sync job (pg-boss) calling the FFBB API                                                          | Planned after the first release; to be specified as its own module.                                                                                                                    |
| Env validation         | Zod-validated `env.server.ts`                                                                              | Fails at startup on missing variables.                                                                                                                                                 |
| Logging                | pino                                                                                                       | Structured logs, shipped to Scaleway Cockpit.                                                                                                                                          |
| Infrastructure as code | OpenTofu (Scaleway provider) + Docker Compose for local Postgres and Mailpit                               | Keeps environments reproducible; documented in the Makefile and `README.md`.                                                                                                           |
| Push notifications     | Web Push (VAPID) with the `web-push` library; subscriptions stored in Postgres; sent by the pg-boss worker | Required by the PWA scope. iOS only delivers push to an installed PWA (16.4+), so installability matters. Needs explicit user opt-in.                                                  |
| Analytics              | Plausible or Umami                                                                                         | Cookie-free, avoids a consent banner.                                                                                                                                                  |
| Tooling                | `mise` or `.nvmrc` for Node version, Renovate                                                              | Pins the toolchain across machines and CI.                                                                                                                                             |
| Pull request template  | `.github/pull_request_template.md`                                                                         | Gives every PR the same sections: summary, test counts, an unchecked test plan and a short checklist of what must change with the code. Mirrors the pull request rules in `CLAUDE.md`. |

### File tree

```
hoopers-club/
├── apps/
│   ├── pwa/                              ← React Router v8 (framework mode)
│   │   ├── app/
│   │   │   ├── routes/
│   │   │   │   ├── _public._index.tsx        ← home page (empty path)
│   │   │   │   ├── _public.blog._index.tsx   ← post feed
│   │   │   │   ├── _public.blog.$slug.tsx    ← post
│   │   │   │   ├── _public.$.tsx             ← pages resolved by path
│   │   │   │   ├── auth.connexion.tsx, auth.deconnexion.ts, auth.invitation.$token.tsx, auth.reinitialiser-mot-de-passe.tsx
│   │   │   │   ├── compte.tsx                ← account page of the signed-in user (editors and above are sent to admin.compte.tsx)
│   │   │   │   ├── admin.tsx, admin._index.tsx, admin.utilisateurs._index.tsx, admin.utilisateurs.$id.tsx, admin.invitations.tsx, admin.perimetres.tsx, admin.compte.tsx
│   │   │   │   ├── admin.pages._index.tsx, admin.pages.nouvelle.tsx, admin.pages.$id.tsx, admin.systemes._index.tsx, admin.systemes.nouveau.tsx, admin.systemes.$id.tsx, admin.systemes.choix.tsx, admin.types-de-blocs.tsx
│   │   │   │   ├── admin.*.tsx               ← pages, articles, categories, menus, …
│   │   │   │   ├── api.auth.$.ts             ← Better Auth handler
│   │   │   │   ├── api.push.subscribe.ts     ← push subscription
│   │   │   │   └── sitemap[.]xml.ts, rss[.]xml.ts, healthz.ts   ← resource routes
│   │   │   ├── features/                 ← UI per domain: components, form schemas
│   │   │   │   └── access/ account/ admin/ auth/ invitations/ scopes/ users/ layouts/ pages/ posts/ menus/ media/ plays/ push/
│   │   │   ├── components/ui/            ← shadcn/ui and cross-feature UI
│   │   │   ├── emails/                   ← React Email templates (French)
│   │   │   ├── lib/                      ← auth.server.ts, auth.client.ts, session.server.ts, safe-redirect.ts, password.server.ts, rate-limit.server.ts, env.server.ts, mail.server.ts, storage.server.ts, logger.server.ts
│   │   │   ├── sw.ts                     ← service worker (push only)
│   │   │   └── entry.client.tsx, entry.server.tsx, root.tsx
│   │   ├── public/                       ← icons
│   │   ├── e2e/                          ← Playwright
│   │   ├── .storybook/
│   │   └── react-router.config.ts, vite.config.ts, vitest.config.ts
│   └── worker/                           ← pg-boss jobs (purge of expired auth data, scheduled publishing, push sending, FFBB sync)
├── packages/
│   ├── db/                               ← Drizzle schema, migrations, drizzle.config.ts, seed
│   ├── core/                             ← framework-agnostic domain modules, shared by pwa and worker
│   │   └── access/ pages/ posts/ menus/ media/ plays/ push/ ffbb/
│   │       └── queries.server.ts, mutations.server.ts, schemas.ts, types.ts   (access also has rules.ts, errors.ts, tokens.ts)
│   └── config/                           ← tsconfig, eslint, prettier
├── documentation/
│   ├── plans/ (index.md)
│   ├── database-diagram.mermaid
│   └── kickoff.md
├── infra/                                ← Dockerfiles, OpenTofu
├── .github/workflows/, .github/pull_request_template.md, .husky/
└── Makefile, README.md, turbo.json, pnpm-workspace.yaml, docker-compose.yml, .env.example, commitlint.config.*, renovate.json, .nvmrc
```

Design rule: the modules in `packages/core` (`queries.server.ts`, `mutations.server.ts`) never touch `Request` or `Response`. Route loaders and actions in `apps/pwa` parse input, check access, call these modules and return the result, and the worker calls the same modules. This keeps the domain logic shared and reusable if an API is ever needed.

Changes from the initial tree: no separate backend, so `api.server.ts`, `http.server.ts` and the JWT handling are gone and the auth library manages cookie sessions. Domain logic moved from the app into `packages/core` because the worker needs access evaluation and publishing logic too. Added `packages/`, `worker/`, `infra/` and `documentation/`, plus routes for the auth handler, invitations and push subscriptions, a service worker, and places for e2e tests, Storybook and email templates.

### Architecture

There is no separate API. Route loaders and actions call Drizzle through the framework-agnostic domain modules in `packages/core`. Revisit this only for a mobile app, a second consumer or independent scaling; the modules can then be wrapped in an API (for example Hono) without rewriting business logic.

### Developer entry point (Makefile)

The Makefile is the go-to file for developers, and `make` with no argument runs `make help`. Proposed targets:

| Target                         | What it does                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `help`                         | List all targets with their description (default)                                                                        |
| `setup`                        | First-time setup: install dependencies, copy `.env.example` to `.env`, start services, migrate and seed                  |
| `dev`                          | Run the PWA and the worker in watch mode                                                                                 |
| `services-up`, `services-down` | Start or stop local Postgres and Mailpit (Docker Compose)                                                                |
| `build`, `start`               | Build all apps and packages; run the production build locally                                                            |
| `lint`, `format`, `typecheck`  | ESLint and Prettier check; format all files; TypeScript check across the monorepo                                        |
| `test`, `test-e2e`             | Unit and component tests (Vitest); end-to-end tests (Playwright)                                                         |
| `storybook`                    | Run Storybook                                                                                                            |
| `check`                        | `lint` + `typecheck` + `test`; run before committing                                                                     |
| `db-generate`                  | Generate a migration from schema changes (drizzle-kit); update `documentation/database-diagram.mermaid` at the same time |
| `db-migrate`, `db-seed`        | Apply migrations; seed local data (admin and demo accounts, then the demo content of plan 016)                           |
| `db-reset`, `db-studio`        | Drop, migrate and seed the local database; open Drizzle Studio                                                           |
| `infra-plan`, `infra-apply`    | Preview and apply infrastructure changes with OpenTofu from `infra/`                                                     |
| `clean`                        | Remove build output and caches                                                                                           |

Deployment is handled by CI (GitHub Actions), so there are no deploy targets.

# Overview

The HoopersClub application is a CMS for managing a basketball club's website. It allows content to be created through pages and posts.

It also includes an administration area.

The product is French only: the interface and the content are in French. There is no i18n library, no locale in URLs and no `hreflang`, and validation messages, authentication errors and email templates are written in French.

The first release covers layouts, access, pages, posts (with push notifications), menus, media and plays. The FFBB module (calendar synchronization) is planned for a later release.

# Main modules

## 1. Layouts module

The Layouts module defines the layout of a piece of content as a list of blocks stacked vertically. Blocks can be reordered by drag and drop. Block content can be edited at any time. Each block can have a minimum role required to see it; the server filters out blocks the user's rank does not allow.

Each block defines a specific content type; here is a non-exhaustive list:

- text formatted in markdown
- separator
- image gallery
- a play (an animated basketball system, see the Plays module)
- …

Each Layout instance is defined by the content type (Post, Page, etc.) that "carries" it. To define which blocks may appear for a given content type, the administrator has an association area. The system must allow additional modules to create new blocks, which will be configured in this area.

A layout is saved as a whole, with a version check: two editors who work on the same layout cannot overwrite each other silently, the second save is refused with a conflict. A block above an editor's role is sent to them as a locked placeholder with no content: they can move it but not read, change or remove it, and the server keeps its content. Markdown is sanitized when rendered: no raw HTML, no `javascript:` links and no remote images. The reference, with the save protocol, the error codes and how a page or a post embeds the editor, is [layouts.md](layouts.md).

## 2. Access module

The Access module defines access rights to the site's pages and publications. It is based on roles and scopes. Roles are fixed and ranked, each inheriting the rights of the roles that follow it:

1. `admin`
2. `manager`
3. `editor`
4. `member`
5. `viewer`
6. `public` (unauthenticated)

Scopes are named and created by an administrator in the global configuration. A scope has two unique texts, each unique whatever its case: a name, its identifier, which is always a slug (lower case letters, digits and single hyphens, such as `equipe-jeunes`), and a label, the text shown to people (`Équipe Jeunes`). The administrator types the label and the name follows it as a slug, which can be changed. A scope is applied to content: a page, a post, a play or an image carries one or several scopes (up to 20, stored in a link table per content: `page_scopes`, `post_scopes`, `play_scopes`, `image_scopes`). On a page, children inherit their parent's scopes, or replace them with their own list (`inherit` or `own`; an own list left empty means no scope); the other contents carry their scopes directly. A scope cannot be deleted while content or assignments still use it; the admin lists what blocks the deletion, and there is no automatic cascade.

A user has zero or more assignments, each a `{role, scope}` pair. A null scope applies globally, for example `{ role: manager, scope: null }`; `{ role: editor, scope: 'partners' }` makes the user an editor on content in the `partners` scope. Only `admin`, `manager`, `editor` and `member` are stored: `viewer` is implicit for every account (so every signed-in user is at least `viewer` everywhere, and the role can never be assigned or invited) and `public` is a visitor. An `admin` is always global (a database check enforces it), while `manager`, `editor` and `member` can be global or scoped, and the same role on the same scope is given once. The effective rank on a piece of content is the highest role among the user's assignments that have no scope or that match any of the content's effective scopes (one is enough); on content without a scope, only global assignments count.

### Viewing

- A page or post has a minimum role to view it (inherited with override on pages), and a layout block can have its own minimum role. The server filters out blocks the user's rank does not allow, so hidden blocks are never sent to the client.
- A visitor without an account who requests restricted content is redirected to the login page and returned to the page after signing in. A signed-in user whose rank is too low sees an explicit "access denied" page.
- Menus and listings only show items the user can view.
- Limitation: since every authenticated user is at least `viewer`, content meant only for a scope's members needs a minimum role above `viewer` (for example `editor` on the `partners` scope). A per-scope "members only" setting that ignores the global `viewer` floor can be added later without changing the model.

### Rights by role

Edit rights come from the user's effective rank, set globally and not per page.

- `member` takes part in the club's life, within its scope. It is a rank between `viewer` and `editor`: the features that need it (participation) define what it unlocks, and it never reaches the administration area, which starts at `editor`.
- `editor` creates and edits content within its scope and can delete their own drafts.
- `manager` also publishes, withdraws and deletes content, and manages role assignments and invitations, within its scope. An `editor` never manages assignments, even for the role they hold. With a global assignment it also edits menus.
- `admin` also manages scopes, layouts and settings globally, and can do everything.
- A scoped user can create a page only under a parent whose effective scope they hold; a top-level page needs a global role. On a post, a play or an image they must choose at least one scope, and only scopes where they hold the role.
- Changing an element's scopes needs `manager` or above on the element, and only adds or removes scopes the user holds as a manager; the other scopes of the element stay. Ending with no scope (or `inherit` on a page) needs a global `manager`. An image can be used by a page, a post or a layout only when it has no scope or shares at least one scope with it. Moving a page under another parent shows a warning when its inherited scope would change.

### Assigning roles

The rules live in `packages/core/access/rules.ts`, as pure functions that return a decision (allowed, or refused with a reason the web app translates into French). The mutations load the actor and the target fresh from the database, apply the rules and change nothing when they refuse. The screens only offer what the rules allow, and the server checks again, so a forged request is refused too.

- The actor must be a `manager` or an `admin`, and must hold at least role R on scope S to give R on S. Giving a global role needs a global assignment of at least that rank, so a scoped user can never give a global role.
- Nobody changes their own assignments, nor those of a user who outranks them. A user "outranks" another when their highest role in any scope is strictly higher; equal ranks may manage each other inside the actor's scopes.
- The same rules apply to taking a role back.
- The last global `admin` cannot be removed. The operations that could remove an admin lock the admin assignments first, so two admins removing each other at once leave exactly one.

### Invitations

An invitation is the only way to create an account after the seed. It holds an email address (lower case), any number of `{role, scope}` pairs up to 10, the same pair at most once (no pair means a plain viewer), the person who sent it and an expiry of 7 days. The pairs are stored in `invitation_assignments`. Only a hash of its token is stored.

- Who may invite: a manager or admin, for roles they could all give: one refused pair refuses the whole invitation. A global manager manages every invitation except those that give a role above theirs; a scoped manager manages the ones they sent and the ones with a pair on one of their scopes. An address has at most one pending invitation (an expired one still holds it: it is resent or cancelled), and an address that already has an account cannot be invited.
- Resending gives the invitation a new link and expiry and kills the old link. Cancelling deletes it.
- The invitations screen lists the pending and expired invitations a person may manage, 20 per page, with a search on the email (partial, case-insensitive) and two filters, by role (`role`) and by scope or global (`perimetre`), all kept in the URL. A role and a scope together must be met by the same pair, and an unknown value is ignored.
- Editing replaces the pairs of a pending invitation, for a person who may manage it and give every new pair. The link and the expiry stay the same and no email is sent; an expired invitation must be resent first.
- The invitee opens `/auth/invitation/<token>`, chooses a name and a password, and the account is created with a verified email, one role assignment per invited pair and a session, in one transaction. The password is hashed with Better Auth's own function, passed to `packages/core`, which never imports Better Auth.
- The link works once. A link that is unknown, used, expired or cancelled shows the same page (404). It is also refused when its sender no longer exists or can no longer give every role, so an invitation never outlives the authority of the person who sent it.
- The invitation page is rate limited per client (60 views and 10 attempts per 5 minutes), with the counters in the `rate_limit` table.
- Accepted and expired invitations are purged by the worker 30 days after they expire.

### Users

Managers and admins reach the users screen. It lists every user (name, email, roles) ordered by name, 20 per page, with a search on name or email (partial, case-insensitive) and two filters, by role (`role`) and by scope or global (`perimetre`), all kept in the URL. A role and a scope together must be met by the same assignment, and an unknown value is ignored. A manager sees every user but can only give or take back roles inside their own scopes. Only an `admin` deletes an account, never their own and never the last admin, after typing the account's email. Deleting removes the account, its sessions, its credentials and its assignments for good; the invitations it sent and, in later plans, its content are kept, with the author cleared.

### Account page

`/compte` shows the user, their roles (read-only) and three forms. Whoever can enter the administration (editor and above) gets the same page at `/admin/compte`, inside the administration layout, and `/compte` redirects them there (the query string is kept, since the email-change link comes back with `?email=confirm`):

- the name;
- the password, with the current password, which closes the other sessions;
- the email address, in two confirmations by email: a link sent to the current address approves the change, then a link sent to the new address confirms it, and the address only changes after the second. The answer is identical whether or not the new address is taken, and nothing is sent in that case. A Google account already linked keeps working, since it is linked by its own identifier. An admin cannot change another person's address.

### Administration area

`/admin` is for `editor` and above. Its navigation is filtered by rank (users and invitations for managers, scopes, block types and the site header for admins) and becomes a drawer on small screens. On larger screens it folds to an icon rail with a toggle (or `Ctrl/Cmd + B`); a folded rail half-opens over the page on hover or keyboard focus to show the labels, without moving anything. The choice is the `sidebar_state` cookie, read by the layout loader so the server renders the right state with no flash. Every route checks its own rank, since a child loader can be called without the layout: a visitor is redirected to the login page, and a signed-in user whose rank is too low gets a 403 shown as an "Accès refusé" page.

### Site settings

The title, the header colour, the text colour (computed unless an admin chooses one) and the two header images (a banner and a logo) of the public site are settings of the whole site, kept in one row. Everyone reads them; only a global `admin` changes them, in `/admin/entete`. The images must be public, and the library refuses to restrict or delete one that the header uses. The reference is [site.md](site.md).

### Authentication

Better Auth handles identity and sessions only; roles and scopes stay in our tables.

- Sign-up is closed on every path (password, one-time password, Google). Accounts come from the seed (the first account, from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`) and from an invitation. Email verification is not required, since an invitation proves the address by being delivered to it.
- Passwords have 12 to 128 characters. A reset link is valid for one hour and signs the account out everywhere.
- A one-time password has 6 digits, is valid for 5 minutes and allows 3 attempts.
- Requesting a one-time password or a password reset answers the same way for every address, so the response never reveals which addresses have an account. Emails are sent in the background for the same reason.
- Sessions are cookie sessions stored in the database, valid for 30 days and refreshed once a day while the user is active. Cookies are `httpOnly` and `sameSite=lax`, and `secure` when `APP_URL` is https.
- A Google sign-in is linked to the existing account with the same address, since Google verifies addresses. A provider that does not verify addresses must not be added without turning this linking off. The Google button is shown only when the Google client is configured.
- Rate limits are stored in the database (`rate_limit` table), so they hold across restarts and replicas. Password sign-in and one-time password sign-in allow 10 attempts a minute, one-time password requests 5 every 5 minutes and reset requests 3 every 5 minutes. Better Auth tells clients apart by the first address of `X-Forwarded-For`: the reverse proxy in front of the app must overwrite that header, or clients could forge it. Without a client address, every visitor shares one counter per route.
- The worker purges expired sessions, expired verifications (one-time passwords, reset tokens) and stale rate limit counters every day at 03:00 (Europe/Paris).

### Features

The Access module also requires the following features:

- invite-only account creation: an invitation sent by email fixes the invitee's roles (any number of role and scope pairs, which can be edited until it is accepted)
- user authentication via OAuth (Google first), a one-time password sent by email, or email and password
- password change handling via email (reset link) and from the account page
- editing of account information from the account page: name, email address (two confirmations) and password; roles are read-only
- role assignment by other users, within the limits described in Assigning roles
- management of users, role assignments and scopes through the administration area

## 3. Pages module

The Pages module allows pages to be created:

- a **page** is intended for **static**, relatively timeless content
  For example: `Home`, `About`…
- pages have no facets (or tags)
- pages can be organized hierarchically as a tree, a page being able to have a parent page. The hierarchy uses `parent_id` plus a stored, unique `path` (for example `club/teams/u13`) and a `position` for sibling order. It is limited to 3 levels and page URLs mirror it. The home page is a page with an empty path. Moving or renaming a page rewrites its descendants' paths in one transaction and records the old paths in a redirects table.
- Each page is associated with a Layout instance
- Moving or renaming a page that is not a draft leaves a redirect from each old path (`301`), which is followed only when the target page is readable or asks for a login
- The reference, with the data model, the rights, the public answers and the SEO output, is [pages.md](pages.md)

Pages have the following information:

- `publicationStartDate`: publication start date; it is required when the post is published, and the creation form fills it with the current time
- `publicationEndDate`: publication end date
- `publicationStatus`: publication status (draft / published / withdrawn)
- `scope`: `inherit` (default) or `own` with a list of scopes, empty for none (see the Access module)
- `minRole`: minimum role to view the page (inherited from the parent unless overridden; the default at the root is `public`)
- `slug`: URL segment, unique among siblings; the top-level slugs `blog`, `admin`, `auth`, `api`, `sitemap.xml`, `rss.xml`, `healthz`, `compte` and `medias` are reserved (the last two are existing routes)
- `parentId`: parent page (maximum depth of 3 levels)
- `position`: order among siblings
- `path`: derived, stored, unique full path (e.g. `club/teams/u13`); empty for the home page
- `title`: title
- `excerpt` (optional, 300 characters at most): the summary of the feed; when it is empty the feed shows a preview of the first public text of the layout, which is not stored
- `categories` and `tags`: any number up to 3 categories and 10 tags per post, managed by global managers and admins, and used as filters of the feed
- `seoTitle` (optional): recommended length 60 characters
- `seoDescription`: recommended length 160 characters
- `seoImage`: recommended size 1200 × 630 pixels, JPG or PNG format

### Publication

These rules apply to pages and posts. Content is visible to the public when `publicationStatus` is `published` and now is between `publicationStartDate` and `publicationEndDate` (both optional). Once the end date has passed the content is simply hidden and its status is left unchanged. `draft` and `withdrawn` content is never public. Users who can edit the content still see it in the admin, and they also see it on its public path with a "Brouillon" or "Non publiée" banner, so there is no separate preview route; everyone else gets a `404`.

## 4. Posts module (Articles)

A **post** is intended for **chronological** content that is updated regularly (_Press releases_, _Technical publications_, …)

- they are inherently associated with a **publication date**
- they usually appear in a blog feed, often from most recent to oldest
- they can be classified by facets
  - categories
  - tags
- they can be syndicated via RSS feeds
- Each post is associated with a Layout instance

Posts have the following information:

- `publicationStartDate`: publication start date
- `publicationEndDate`: publication end date
- `publicationStatus`: publication status (draft / published / withdrawn)
- `scopes`: a list of scopes, empty by default (see the Access module)
- `minRole`: minimum role to view the post (default `public`)
- `slug`: URL segment, unique
- `notifySubscribers`: send a push notification when the post is published (default off, see Push notifications)
- `title`: title
- `seoTitle` (optional): recommended length 60 characters
- `seoDescription`: recommended length 160 characters
- `seoImage`: recommended size 1200 × 630 pixels, JPG or PNG format

### URLs

Posts live under `/blog`: the feed at `/blog` and a post at `/blog/:slug`. Visibility follows the Publication rules in the Pages module. The feed filters are search parameters: `/blog?categorie=communiques&etiquette=u13&page=2`. The posts also feed `/rss.xml` and `/sitemap.xml`. The reference, with the rights, the queries and the public answers, is [posts.md](posts.md).

### Push notifications

- The only push trigger is the publication of a new post. A post has a `notifySubscribers` toggle, off by default, set by someone allowed to publish (`manager` or above within the post's scope).
- The notification is sent once, when the post is published (at `publicationStartDate` for scheduled posts), never on later edits.
- There is a single topic (new posts).
- Anonymous visitors can subscribe and are treated as rank `public`, so they only receive public posts. Signed-in subscribers are checked against their rank, scope and `minRole` at send time.
- The payload is a short French title, body and URL, never content from restricted blocks.
- Manual announcements, match reminders and FFBB-driven notifications are out of scope for the first release.

## 5. Menus module

The site has two fixed menus, `main` and `footer`, created by the migration (not the seed: a fresh install must work). Creating additional menus is not planned for the first release. They are configured through the administration area by `manager` and `admin` users who hold a global role. Changes apply immediately.

A menu is a tree of items with at most two levels, in both menus. Each item has a French `label`, a `position` among its siblings, an optional parent, and at most one target:

- `page` or `post`: stored by id, so renaming or moving content never breaks the link
- `url`: an external URL, opened in a new tab with `rel="noopener noreferrer"`
- `route`: a built-in route: the login page, the account page and the blog feed, each with its audience

A parent item may have no target and then only acts as a heading. It is shown only if at least one of its children is visible.

Items are shown only to users who can view their target (publication status and dates, and `minRole`). The admin flags items whose target is unpublished, expired or deleted. The menu tree is read and filtered for each request; a cache is left for the deployment plan. See [menus.md](menus.md).

The admin edits menus with a drag-and-drop tree editor. Footer links such as legal notices and the privacy policy are regular pages linked from the footer.

## 6. Media module

The Media module is a library of images used by `seoImage` fields and by layout blocks such as the image gallery.

- users who can create content (`editor` and above) can upload images
- each image has an alternative text
- accepted formats and the maximum size are configured in the application (proposed: JPG, PNG and WebP, 10 MB)
- image variants are generated on upload: `320`, `800` and `1600` pixels wide as WebP files, never enlarging an image, plus the re-encoded `original` (EXIF metadata removed, orientation applied)
- layout blocks pick images from the library through a picker
- each image has `minRole` (default `viewer`) and an optional `scope` (default `null`), evaluated like content
- public images (`minRole` `public`) are stored in a public bucket and cached through the CDN; restricted images are stored in a private bucket and served through the app, which checks the user's rank and redirects to a short-lived presigned URL
- a block can only use images whose `minRole` is at or below the block's own; the admin warns when a public image is used only in restricted blocks
- an image that a block uses cannot be deleted, and cannot be made more restricted than the least restricted block that uses it; the refusal says how many blocks use it
- `seoImage` and the banner and logo of the site header must be public images, and an image that a page or the header uses as such cannot be restricted or deleted
- every image is addressed as `/medias/:id/:variant`: a public image redirects to the CDN, a restricted one to a presigned URL valid for 60 seconds after the rank check, with `401` for a visitor, `403` for a signed-in user whose rank is too low and `404` for an unknown id or variant; the routes, the limits and the error codes are described in [media-routes.md](media-routes.md)

## 7. Plays module

The Plays module holds the basketball plays (« systèmes de jeu ») that coaches draw and show: a court, players, a ball, and their movements over time, with steps, screens and variants.

- a play is one document stored as JSON, with a title, a status (`draft`, `published`, `withdrawn`), an optional scope and a minimum role (« Visible par »); it has no owner, and `createdBy` is only the trace of its author
- the animation engine is pure TypeScript shared by the server (validation on save) and the browser (editor and player); a play with problems can be kept as a draft but not published
- access follows the posts, without dates: `editor` on the scope creates and edits, `manager` publishes and deletes, and a published play is read by whoever its audience reaches
- the administration has a library list and a drawing editor with a timeline, in « Systèmes de jeu »; saving is the save of the form, with the version check of the other modules
- a layout block of type `play` shows a published play with its player on a page or a post; the block stores only the id, and the viewer receives the play only if they may see it
- the interface is French only, and the code of the editor comes from the phoopers project, ported without its accounts and storage

The reference, with the document, the rules, the editor and the block, is [plays.md](plays.md).
