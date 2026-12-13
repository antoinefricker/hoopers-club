import { describe, expect, it } from 'vitest';

import { RedirectError } from './errors';
import { parseRedirectInput } from './schemas';

const id = '2b1d7f0e-5c1e-4c7e-9a52-0f6a3f1d9b11';

describe('parseRedirectInput', () => {
  it('trims the address', () => {
    expect(parseRedirectInput({ fromPath: ' old ', pageId: id })).toEqual({
      fromPath: 'old',
      pageId: id,
    });
  });

  it.each([
    {},
    { fromPath: 'old' },
    { fromPath: 'old', pageId: 'nope' },
    { fromPath: 'old', pageId: id, extra: 1 },
    { fromPath: 'a'.repeat(301), pageId: id },
    null,
  ])('refuses %j', (raw) => {
    expect(() => parseRedirectInput(raw)).toThrow(RedirectError);
  });
});
