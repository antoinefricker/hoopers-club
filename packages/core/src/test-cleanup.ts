/**
 * Cleanup for the tests that write to the shared local database.
 *
 * Test files run in parallel on one database. An operation of one file can lock rows that the
 * cleanup of another file deletes (`lockAdmins` locks every global admin assignment, and deleting a
 * test account deletes its assignments), and Postgres then stops one of the two transactions with
 * a deadlock. When that happened to the cleanup, the rest of it was skipped and the rows of the
 * file stayed in the database for good. The other transaction ends soon, so trying again works.
 */

/** The code Postgres gives to a transaction that it stops to break a deadlock. */
const DEADLOCK_CODE = '40P01';

/** Whether an error, or the error that it wraps (the ORM wraps driver errors), is a deadlock. */
export function isDeadlock(error: unknown): boolean {
  for (let current = error; current instanceof Error; current = current.cause) {
    if ((current as Error & { code?: unknown }).code === DEADLOCK_CODE) return true;
  }
  return false;
}

type CleanUpOptions = {
  /** How many times the cleanup runs at most. */
  attempts?: number;
  /** The wait before trying again, multiplied by the number of the attempt and by a random factor. */
  waitMs?: number;
};

/**
 * Runs a cleanup, and runs it again from the start after a deadlock. The deletions must be safe to
 * repeat, which they are: they delete what carries the suffix of the test file. Any other error,
 * and a deadlock on the last attempt, is thrown.
 */
export async function cleanUpAfterTests(
  run: () => Promise<void>,
  { attempts = 5, waitMs = 50 }: CleanUpOptions = {},
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (!isDeadlock(error) || attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, waitMs * attempt * (0.5 + Math.random())));
    }
  }
}
