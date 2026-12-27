import { describe, expect, it } from 'vitest';

import { parseSidebarCookie } from './sidebar-state';

describe('parseSidebarCookie', () => {
  it.each<[string, string | null, boolean]>([
    ['no Cookie header', null, true],
    ['an empty header', '', true],
    ['no sidebar cookie', 'theme=dark; lang=fr', true],
    ['an invalid value', 'sidebar_state=maybe', true],
    ['an empty value', 'sidebar_state=', true],
    ['an expanded menu', 'sidebar_state=true', true],
    ['a collapsed menu', 'sidebar_state=false', false],
    ['a collapsed menu among other cookies', 'theme=dark; sidebar_state=false; lang=fr', false],
    ['a cookie whose name only ends like ours', 'x_sidebar_state=false', true],
    ['the last value when repeated', 'sidebar_state=true; sidebar_state=false', false],
  ])('%s', (_name, header, expected) => {
    expect(parseSidebarCookie(header)).toBe(expected);
  });
});
