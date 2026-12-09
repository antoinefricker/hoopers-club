// @vitest-environment node
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { RESERVED_SLUGS } from '@hoopers-club/core/pages/rules';
import { describe, expect, it } from 'vitest';

const routesDirectory = fileURLToPath(new URL('../../app/routes', import.meta.url));

/** The first path segment of every flat route file: `admin.pages._index.tsx` is `admin`. */
const topLevelSegments = new Set(
  readdirSync(routesDirectory)
    .map((file) => file.split('.')[0]!)
    // Pathless layouts (`_public`) are not part of an address.
    .filter((segment) => !segment.startsWith('_')),
);

/** Reserved for what comes later: no route yet, and no page may take them in the meantime. */
const NOT_BUILT_YET = ['blog', 'sitemap', 'rss'];

describe('reserved page slugs', () => {
  it('are routes of the application, or names kept for a coming one', () => {
    for (const slug of RESERVED_SLUGS) {
      const first = slug.split('.')[0]!;
      expect(
        topLevelSegments.has(first) || NOT_BUILT_YET.includes(first),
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
