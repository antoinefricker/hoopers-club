import { describe, expect, it } from 'vitest';

import { formatParisDateTime, parseParisDateTime } from './dates';

describe('parseParisDateTime', () => {
  it('reads winter time as UTC+1 and summer time as UTC+2', () => {
    expect(parseParisDateTime('2026-01-15T10:30')).toEqual(new Date('2026-01-15T09:30:00Z'));
    expect(parseParisDateTime('2026-07-15T10:30')).toEqual(new Date('2026-07-15T08:30:00Z'));
  });

  it('handles both clock changes of 2026', () => {
    // 29 March: 02:00 becomes 03:00. 25 October: 03:00 becomes 02:00.
    expect(parseParisDateTime('2026-03-29T01:30')).toEqual(new Date('2026-03-29T00:30:00Z'));
    expect(parseParisDateTime('2026-03-29T03:30')).toEqual(new Date('2026-03-29T01:30:00Z'));
    expect(parseParisDateTime('2026-10-25T01:30')).toEqual(new Date('2026-10-24T23:30:00Z'));
    expect(parseParisDateTime('2026-10-25T04:30')).toEqual(new Date('2026-10-25T03:30:00Z'));
  });

  it('reads a blank as no date and refuses what is not a date', () => {
    expect(parseParisDateTime('')).toBeNull();
    expect(parseParisDateTime('  ')).toBeNull();
    for (const bad of [
      'tomorrow',
      '2026-13-01T10:00',
      '2026-02-30T10:00',
      '2026-01-01',
      '2026-01-01T24:00',
    ]) {
      expect(parseParisDateTime(bad)).toBeUndefined();
    }
  });
});

describe('formatParisDateTime', () => {
  it('writes an instant back as Paris time', () => {
    expect(formatParisDateTime(new Date('2026-01-15T09:30:00Z'))).toBe('2026-01-15T10:30');
    expect(formatParisDateTime(new Date('2026-07-15T08:30:00Z'))).toBe('2026-07-15T10:30');
    expect(formatParisDateTime(null)).toBe('');
  });

  it('round-trips outside the skipped hour', () => {
    for (const value of ['2026-01-01T00:00', '2026-06-30T23:59', '2026-10-25T04:00']) {
      expect(formatParisDateTime(parseParisDateTime(value) as Date)).toBe(value);
    }
  });
});
