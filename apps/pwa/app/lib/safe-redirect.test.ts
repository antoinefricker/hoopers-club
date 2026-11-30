import { describe, expect, it } from 'vitest';

import { safeRedirect } from './safe-redirect';

describe('safeRedirect', () => {
  it.each(['/', '/compte', '/admin/pages?tab=1', '/blog/un-article#commentaires'])(
    'keeps the path %s',
    (path) => {
      expect(safeRedirect(path)).toBe(path);
    },
  );

  it.each([
    ['an absolute URL', 'https://evil.example/compte'],
    ['a protocol-relative URL', '//evil.example'],
    ['a backslash host', '/\\evil.example'],
    ['a backslash anywhere', '/compte\\..\\evil'],
    ['a tab inside the slashes', '/\t/evil.example'],
    ['a newline inside the slashes', '/\n/evil.example'],
    ['a javascript URL', 'javascript:alert(1)'],
    ['a relative path', 'compte'],
    ['an empty string', ''],
  ])('falls back for %s', (_label, target) => {
    expect(safeRedirect(target)).toBe('/');
  });

  it.each([undefined, null, 42, {}, ['/compte']])('falls back for the non-string %j', (target) => {
    expect(safeRedirect(target)).toBe('/');
  });

  it('uses the given fallback', () => {
    expect(safeRedirect('//evil.example', '/compte')).toBe('/compte');
  });
});
