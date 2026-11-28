// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { formatDate } from './format-date';

describe('formatDate', () => {
  it('formats as DD/MM/YYYY', () => {
    expect(formatDate('2026-11-28T12:00:00Z')).toBe('28/11/2026');
    expect(formatDate(new Date('2026-01-05T12:00:00Z'))).toBe('05/01/2026');
  });

  it('uses the Paris time zone in winter (UTC+1)', () => {
    expect(formatDate('2026-11-28T23:30:00Z')).toBe('29/11/2026');
  });

  it('uses the Paris time zone in summer (UTC+2)', () => {
    expect(formatDate('2026-07-14T22:30:00Z')).toBe('15/07/2026');
  });

  it('accepts timestamps', () => {
    expect(formatDate(Date.UTC(2026, 11, 25, 12))).toBe('25/12/2026');
  });
});
