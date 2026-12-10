import { describe, expect, it, vi } from 'vitest';

import { cleanUpAfterTests, isDeadlock } from './test-cleanup';

/** What the database driver throws when Postgres stops a transaction to break a deadlock. */
const deadlock = () => Object.assign(new Error('deadlock detected'), { code: '40P01' });

/** An error that wraps another one, like the query errors of the ORM do. */
const wrapping = (cause: unknown) => new Error('Failed query', { cause });

describe('isDeadlock', () => {
  it('recognises the deadlock code, also when the ORM wraps the error', () => {
    expect(isDeadlock(deadlock())).toBe(true);
    expect(isDeadlock(wrapping(deadlock()))).toBe(true);
    expect(isDeadlock(wrapping(wrapping(deadlock())))).toBe(true);
  });

  it('does not take other errors for one', () => {
    expect(isDeadlock(new Error('boom'))).toBe(false);
    expect(isDeadlock(Object.assign(new Error('x'), { code: '23503' }))).toBe(false);
    expect(isDeadlock(wrapping(Object.assign(new Error('x'), { code: '23503' })))).toBe(false);
    expect(isDeadlock(undefined)).toBe(false);
    expect(isDeadlock('40P01')).toBe(false);
  });
});

describe('cleanUpAfterTests', () => {
  it('runs the cleanup once when nothing goes wrong', async () => {
    const run = vi.fn().mockResolvedValue(undefined);

    await cleanUpAfterTests(run, { waitMs: 0 });

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs the whole cleanup again after a deadlock, until it works', async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce(wrapping(deadlock()))
      .mockRejectedValueOnce(deadlock())
      .mockResolvedValue(undefined);

    await cleanUpAfterTests(run, { waitMs: 0 });

    expect(run).toHaveBeenCalledTimes(3);
  });

  it('gives up with the deadlock after the last attempt', async () => {
    const run = vi.fn().mockRejectedValue(deadlock());

    await expect(cleanUpAfterTests(run, { attempts: 3, waitMs: 0 })).rejects.toMatchObject({
      code: '40P01',
    });

    expect(run).toHaveBeenCalledTimes(3);
  });

  it('does not hide other errors by trying again', async () => {
    const run = vi.fn().mockRejectedValue(new Error('constraint violated'));

    await expect(cleanUpAfterTests(run, { waitMs: 0 })).rejects.toThrow('constraint violated');

    expect(run).toHaveBeenCalledTimes(1);
  });
});
