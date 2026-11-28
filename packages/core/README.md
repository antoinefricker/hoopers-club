# @hoopers-club/core

Framework-agnostic domain modules shared by the web app (`apps/pwa`) and the worker (`apps/worker`).

## Design rule

Modules in this package (`queries.server.ts`, `mutations.server.ts`) never touch `Request` or `Response`, never import from `apps/*` and never import a web framework. Route loaders and actions in `apps/pwa` parse input, check access, call these modules and return the result. The worker calls the same modules.

The rule is enforced by ESLint (`eslint.config.js`) and checked by `src/boundaries.test.ts`.

## Layout

One folder per domain: `access`, `pages`, `posts`, `menus`, `media`, `push`, `ffbb`. Each contains:

| File                  | Content                                 |
| --------------------- | --------------------------------------- |
| `queries.server.ts`   | Data reads (Drizzle)                    |
| `mutations.server.ts` | Data writes (Drizzle)                   |
| `schemas.ts`          | Zod schemas shared by client and server |
| `types.ts`            | Domain types                            |

## Usage

Every file is exposed through the package `exports`:

```ts
import { someQuery } from '@hoopers-club/core/access/queries.server';
```

Files named `*.server.ts` must only be imported from server code.
