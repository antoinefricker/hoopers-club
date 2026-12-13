import { RedirectError, type RedirectErrorCode } from '@hoopers-club/core/redirects/errors';
import { describe, expect, it } from 'vitest';

import { redirectActionError, redirectErrorMessage } from './redirect-errors';

const CODES: RedirectErrorCode[] = [
  'not_found',
  'forbidden',
  'invalid_path',
  'reserved_path',
  'path_taken',
  'from_path_taken',
  'invalid_target',
  'invalid_input',
];

describe('redirectErrorMessage', () => {
  it.each(CODES)('has a French sentence for %s', (code) => {
    const message = redirectErrorMessage(code);
    expect(message.length).toBeGreaterThan(10);
    expect(message).toMatch(/[.]$/);
  });
});

describe('redirectActionError', () => {
  it('maps a redirect error and rethrows anything else', () => {
    expect(redirectActionError(new RedirectError('path_taken'))).toBe(
      redirectErrorMessage('path_taken'),
    );
    const bug = new Error('boom');
    expect(() => redirectActionError(bug)).toThrow(bug);
  });
});
