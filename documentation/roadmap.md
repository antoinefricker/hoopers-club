# Roadmap

The ordered list of implementation plans for the first release. The scope of each module is specified in [kickoff.md](kickoff.md); this file only sets the order, the boundaries between plans and the schema each one introduces.

A detailed plan is written in `documentation/plans/` just before its implementation starts, after asking whether one is required. This roadmap is a proposal and is revised as plans land.

## Principles

- Each plan ships a testable slice of behavior. A plan never ships tables that nothing uses.
- The database schema grows with the features. Each plan creates only the tables it needs and updates `documentation/database-diagram.mermaid`.
- A module only depends on the plans before it, so each plan can be reviewed and merged on its own.

## Plans

| #   | Plan                           | Depends on | Implemented |
| --- | ------------------------------ | ---------- | ----------- |
| 001 | Monorepo scaffold              | none       | yes         |
| 002 | Authentication                 | 001        | yes         |
| 003 | Access module and admin shell  | 002        | yes         |
| 004 | Member role                    | 003        | yes         |
| 005 | Rename the user role to viewer | 004        | yes         |
| 006 | Media                          | 003        | yes         |
| 007 | Layouts                        | 006        | yes         |
| 008 | Pages                          | 007        | yes         |
| 010 | Menus                          | 008        | yes         |
| 015 | Site header                    | 003, 006   | yes         |
| 016 | Demo seed                      | 010, 015   | yes         |
| 017 | Page tree drag and drop        | 008        | yes         |
| 018 | Menu item drag and drop        | 010, 017   | yes         |
| 011 | Infrastructure and deployment  | 010, 015   |             |
| 009 | Posts                          | 007        | yes         |
| 012 | Push notifications             | 009        |             |
| 013 | Observability and hardening    | 002        |             |
| 014 | Scope slugs and display labels | 003        | yes         |
| 023 | Plays: engine and data         | 003        |             |
| 024 | Plays: administration          | 023        |             |
| 025 | Plays: public block and seed   | 024, 007   |             |
| 026 | Plays: multiple balls          | 024        | yes         |

The table is in the order of implementation, and the numbers only name the plans. Posts come after the deployment: the first release ships a public site made of pages, with its menus and its header, and the blog follows. Infrastructure only needs the scaffold technically, but it is sequenced after the menus and the site header so that the first deployment ships a complete public site.

## Scope of each plan

### 001 Monorepo scaffold

pnpm and Turborepo workspace, shared configuration, Husky, Docker Compose services, `packages/db`, `packages/core` skeleton, `apps/pwa`, `apps/worker`, Vitest and Playwright, the Makefile and the CI workflow. No schema.

### 002 Authentication

- Better Auth with the Drizzle adapter: Google OAuth, email one-time password and email with password.
- Sign-up is closed: until plan 003 only the seeded account can sign in. Invitations arrive with the access module, so no role or invitation columns need to be migrated later.
- The French email templates (React Email, Mailpit locally).
- Login and password reset routes, and rate limiting on sign-in.
- Seed of the first admin account. Roles are not stored yet, so every signed-in user is a plain viewer until plan 003.
- Schema: the Better Auth tables (`user`, `session`, `account`, `verification`).
- First version of `documentation/database-diagram.mermaid`.

### 003 Access module and admin shell

- `packages/core/access`: effective rank, scope inheritance, assignment rules and rights checks.
- Invite-only sign-up: an invitation carries any number of role and scope pairs (plan 020), and accepting it creates one role assignment for each.
- The admin layout and navigation, and route guards.
- Admin screens for users, invitations, role assignments and scopes.
- The seed grants the first account the global `admin` role.
- Schema: `scopes`, `role_assignments` and `invitations`.

### 004 Member role

- A `member` role between `viewer` and `editor`, stored, global or scoped, assignable like `editor`. The rank only: what a member can do comes with the features that need it.
- A demo `member` account in the seed.
- Schema: a new `member` value in the `role` enum.

### 005 Rename the user role to viewer

- The implicit base role `user` becomes `viewer` (French: `Lecteur`), so that "user" only means an account. Same rank, same rights, still never stored and never assignable.
- The demo account becomes `viewer@hoopers-club.local`.
- No schema change.

### 006 Media

- Public and private buckets on Object Storage, uploads and image variants.
- The media library, signed URLs for restricted images, and a minimum role and scope per image.
- Schema: `images`.

### 007 Layouts

- The block registry and the drag-and-drop editor.
- Markdown, separator and image gallery blocks, with a minimum role per block filtered on the server.
- Storybook is introduced here.
- Schema: `layouts`, `layout_blocks`, `layout_block_images` and `layout_block_types`.

### 008 Pages

- The page tree with stored paths, redirects, scope inheritance and publication rules.
- SEO fields, public rendering and the home page.
- The administration screen that associates block types with content types (the "association area" of the Layouts module): a rule per block type and content type, optionally limited to a scope and to the role needed to add the block (rules only add), for `admin`, on the `layout_block_types` table from plan 007. It adds the queries and the mutation that read and change it, and serves posts too.
- Embeds `LayoutEditor` in the page form, creates and saves the layout through core inside the page's transaction, renders `LayoutView`, and covers the layout flow end to end (see `documentation/layouts.md`).
- Schema: `pages` and `redirects`.

### 009 Posts

- Posts, categories and tags, the `/blog` feed, RSS and the sitemap.
- Reuses `isPubliclyVisible` and the `publication_status` values from the pages, and the block types screen (`/admin/types-de-blocs`), which already lists the `post` content type.
- The same layout embedding as pages: `LayoutEditor` in the post form, the layout saved in the post's transaction, `LayoutView` on the public post, and an end-to-end test (see `documentation/layouts.md`).
- Adds the post as a target of the menu items (plan 010 built the menus without it): the `post_id` column of `menu_items`, the choice in the editor, the visibility rule, and the blog feed as a built-in route (`BUILT_IN_ROUTES` in `packages/core/src/menus/rules.ts`).
- Adds its demo content and its export to the demo seed (plan 016).
- Any number of categories and tags per post, managed by global managers; the feed filters are search parameters, and the sitemap also lists the public pages. The `notify_subscribers` column is left to plan 012. The detailed scope is in [plan 009](plans/009-posts-12-2026.md), and the reference in [posts.md](posts.md).
- Schema: `posts`, `categories`, `tags`, `post_categories` and `post_tags`.

### 010 Menus

- The two fixed menus (`main` and `footer`), two levels deep.
- Items pointing to a page, a URL or a built-in route, and the drag-and-drop tree editor. Items pointing to a post are added by plan 009.
- Visibility filtering by role. The migration creates the two menus.
- The public layout route (`_public.tsx`) and the header already exist (plan 015): the main menu goes in the slot that `SiteHeader` leaves after the title, and the layout is extended rather than created, and a footer is added under the page.
- Schema: `menus` and `menu_items`.

### 011 Infrastructure and deployment

Dockerfiles, OpenTofu on Scaleway (managed Postgres, buckets, Transactional Email, Secret Manager), continuous deployment and the infrastructure targets of the Makefile. A staging environment comes first, production later. It comes after the menus rather than right after authentication, so until then everything is verified locally and in CI. This plan is also where the first real-environment checks happen: Google OAuth redirect URLs, email deliverability and secure cookies. It also settles what plan 006 left to it: how the CDN of the public image bucket is purged (or its cache lifetime shortened) when an image stops being public, and the request body limit of the proxy in front of the app, which must allow 10 MB uploads. It chooses the trusted proxy headers that give the client address, and the cache lifetime of public pages (the app sends no cache headers on them; restricted and unpublished pages are `private, no-store`). It also decides whether the menu tree is cached, which has to stay keyed by who looks (see the backlog). It also gives the site a configured public URL, so that the sitemap, the RSS feed and the share links stop using the origin of the request (see the backlog). No schema.

### 012 Push notifications

- The service worker with `vite-plugin-pwa`, subscriptions, the `notifySubscribers` toggle and the worker job that sends on publication.
- Adds its demo content and its export to the demo seed (plan 016).
- Schema: `push_subscriptions`, and the `notify_subscribers` column of `posts` (plan 009 leaves it out): this plan adds it, with the toggle in the post form.

### 013 Observability and hardening

Sentry (EU region), `pino` logging, security headers and CSP, and a review of rate limits, including the client address they rely on (Better Auth currently falls back to one shared bucket per path when it cannot read one). No schema.

### 014 Scope slugs and display labels

- A scope name is always a slug, made from what an admin types, and a scope has a separate label that every screen shows. Names that exist before it are left as they are.
- Schema: `label` column on `scopes`, filled from the existing names.

### 015 Site header

- A settings screen in the administration, admin only, where an admin sets what the header of the public site shows: the site title, the colour of the header, the colour of its text, and two optional images, a banner and a logo.
- The images are picked in the media library (006), so they follow the rules of the images: a header image must be public, since visitors are not signed in, and the library refuses to restrict or delete one that the header uses.
- The public header and the title of the browser tab read the site title, instead of a name written in the code. The text is white or black from the colour by default, and an admin can choose its colour; a low contrast is warned about, not refused.
- Schema: `site_settings`, a table with one row (title, header colour, text colour, banner and logo, who saved it and when). Reference: [site.md](site.md).

## Not in the first release

- FFBB module (calendar synchronization), which needs its own design.
- Analytics (Plausible or Umami).
- Legal pages and consent, which are regular pages once plan 008 exists.

### 016 Demo seed

- A demo of the whole site, made of files in the repository (JSON, Markdown and the original images) that `make db-seed` imports through the domain modules, outside production only. It is the reference data set of the end-to-end tests, which only read it.
- `make db-export-seed` writes those files from the local database, so the demo is edited in the administration and exported again.
- A new package, `packages/seed`. Posts, push and FFBB are not covered: plans 009 and 012 add their own content.
- No schema. Reference: [016-demo-seed-12-2026.md](plans/016-demo-seed-12-2026.md).

### 017 Page tree drag and drop

- On the page list, a drag handle lets a person who can edit a page reorder it among its siblings and change its parent in one gesture. The up and down buttons stay as the keyboard alternative.
- One new domain mutation, `repositionPage`, places a page under a parent after a given sibling, with the rules, the path rewrite and the redirects of a move through the page form. A change of parent asks for confirmation, since it changes public addresses.
- No schema. Reference: [017-page-drag-and-drop-12-2026.md](plans/017-page-drag-and-drop-12-2026.md).

### 018 Menu item drag and drop

- The items of a menu are moved with the drag and drop of the page list: between rows, and between levels with a sideways drag or the arrows. The up, down, indent and outdent buttons are removed.
- The projection of a drop and the drag UI (sensors, handle, announcements) are extracted from the page list and shared by both screens.
- No schema, no change in `packages/core`. Reference: [018-menu-drag-and-drop-12-2026.md](plans/018-menu-drag-and-drop-12-2026.md).

### 021 Redirects administration

- An admin-only section, `/admin/redirections`, that lists the redirects recorded by the pages module (search and pagination), creates them by hand, edits their old address and target page (drafts excluded), and deletes them.
- A new core module `packages/core/src/redirects/`.
- No schema. Reference: [021-redirects-admin-12-2026.md](plans/021-redirects-admin-12-2026.md).

### 023 Plays: engine and data

The animation engine of [phoopers](https://github.com/antoinefricker/phoopers) (headless, shared by the server and the browser), the `plays` table, and the rules, queries and mutations that follow the access model of the posts. No screen. The detailed scope is in [plan 023](plans/023-plays-engine-and-data-12-2026.md).

### 024 Plays: administration

The library list and the play editor (court, players, keyframes, steps, screens, branches, playback) in the administration, rewritten in the project's French-only components, with the tabbed publication and access panel like pages and posts. The detailed scope is in [plan 024](plans/024-plays-administration-12-2026.md).

### 025 Plays: public block and seed

A `play` layout block that shows a published play, with its player, on any page; a picker in the block editor; sample plays in the demo seed; and `documentation/plays.md`.

### 026 Plays: multiple balls

A play holds several balls, added one at a time. Each ball is an entity like a player, with its own track, its own timeline row (reorderable like any row) and an orange number badge from the second one. At most one ball per player, enforced by `validatePlay`. A drop on a player now means « holds it until a pass, a shot or another drop ». No schema: the document gains two optional fields. The detailed scope is in [plan 026](plans/026-multiple-balls-12-2026.md). The plays glossary (`documentation/plays-glossary.md`, on `fix/plays-debug`) still has to be updated for several balls once it lands.
