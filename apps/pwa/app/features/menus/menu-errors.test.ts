import { MenuError, type MenuErrorCode } from '@hoopers-club/core/menus/errors';
import { describe, expect, it } from 'vitest';

import { menuActionError, menuErrorMessage, menuErrorStatus } from './menu-errors';

const CODES: MenuErrorCode[] = [
  'forbidden',
  'not_found',
  'invalid_input',
  'invalid_tree',
  'unknown_page',
  'unknown_post',
  'version_conflict',
];

describe('menuErrorMessage', () => {
  it.each(CODES)('has a French sentence for %s', (code) => {
    expect(menuErrorMessage(code)).toMatch(/[A-ZÀ-Ý].*\.$/);
  });

  it('tells the person that nothing was saved after a conflict', () => {
    expect(menuErrorMessage('version_conflict')).toContain('Rechargez la page');
    expect(menuErrorMessage('version_conflict')).toContain('ne sont pas enregistrées');
  });
});

describe('menuErrorStatus', () => {
  it('maps the codes to HTTP statuses', () => {
    expect(menuErrorStatus('forbidden')).toBe(403);
    expect(menuErrorStatus('not_found')).toBe(404);
    expect(menuErrorStatus('version_conflict')).toBe(409);
    for (const code of ['invalid_input', 'invalid_tree', 'unknown_page', 'unknown_post'] as const) {
      expect(menuErrorStatus(code)).toBe(422);
    }
  });
});

describe('menuActionError', () => {
  it('turns a MenuError into a status and a message', () => {
    expect(menuActionError(new MenuError('version_conflict'))).toEqual({
      status: 409,
      message: menuErrorMessage('version_conflict'),
    });
  });

  it('throws anything else again', () => {
    const failure = new Error('database down');
    expect(() => menuActionError(failure)).toThrow(failure);
  });
});
