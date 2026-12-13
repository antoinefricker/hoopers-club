// @vitest-environment node
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { RESERVED_SLUGS } from '@hoopers-club/core/pages/rules';
import { describe, expect, it } from 'vitest';

const routesDirectory = fileURLToPath(new URL('../../app/routes', import.meta.url));

/** The first path segment of every flat route file: `admin.pages._index.tsx` is `admin`. */
const topLevelSegments = new Set(
  readdirSync(routesDirectory)
    // The public routes live under the pathless `_public` layout: `_public.blog._index.tsx` is `blog`.
    .map((file) => {
      // `rss[.]xml.ts` is the address `rss.xml`: the brackets escape the dot of a flat route.
      const [segment] = file
        .replace(/^_public\.(?!tsx$)/, '')
        .replace(/\[\.\]/g, '@@dot@@')
        .split('.');
      return segment!.replace(/@@dot@@/g, '.');
    })
    // Pathless layouts and the index and splat of the public site are not named routes.
    .filter((segment) => !segment.startsWith('_') && segment !== '$'),
);

/** Reserved for what comes later: no route yet, and no page may take them in the meantime. */
const NOT_BUILT_YET: string[] = [];

describe('reserved page slugs', () => {
  it('keep "blog" reserved now that it is a public route', () => {
    // It lives under the pathless `_public` layout, so the scan above skips it.
    expect(RESERVED_SLUGS as readonly string[]).toContain('blog');
    expect(readdirSync(routesDirectory)).toEqual(
      expect.arrayContaining(['_public.blog._index.tsx', '_public.blog.$slug.tsx']),
    );
  });

  it('are routes of the application, or names kept for a coming one', () => {
    for (const slug of RESERVED_SLUGS) {
      const first = slug.split('.')[0]!;
      expect(
        topLevelSegments.has(slug) || topLevelSegments.has(first) || NOT_BUILT_YET.includes(first),
        `"${slug}" is reserved but is no route and not a known future one`,
      ).toBe(true);
    }
  });

  it('cover every top-level route, so a page can never hide one', () => {
    for (const segment of topLevelSegments) {
      expect(
        RESERVED_SLUGS as readonly string[],
        `"${segment}" is a route but a page may take it`,
      ).toContain(segment);
    }
  });
});
