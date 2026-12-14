import type { Database } from '@hoopers-club/db';
import { sql } from 'drizzle-orm';

/**
 * Lets one test file at a time use a table that every test file shares. This one guards the
 * `site_settings` row.
 *
 * The table has one row, shared by every test file, and test files run in parallel on one
 * database. A file that changes the row (the site module) or points it at its own images (the
 * media module) would otherwise undo what another file just set, or fail to delete an image that
 * the other file's row still uses. A file takes this lock before it touches the row and gives it
 * back after it has put the row as it found it; the others wait their turn.
 *
 * The lock is an advisory lock held by a transaction that stays open, so it is freed by Postgres
 * if the test process dies.
 */
const SITE_SETTINGS_LOCK_KEY = 15_000_001;

/**
 * The same, for the two menus and their items: the menus module empties and restores them, and
 * the posts module adds an item to one of them, so a file takes this lock before it writes there.
 */
const MENUS_LOCK_KEY = 15_000_002;

/** Waits for the lock of the site settings and returns the function that gives it back. */
export function lockSiteSettings(db: Database): Promise<() => Promise<void>> {
  return lockWith(db, SITE_SETTINGS_LOCK_KEY);
}

/** Waits for the lock of the menus and returns the function that gives it back. */
export function lockMenus(db: Database): Promise<() => Promise<void>> {
  return lockWith(db, MENUS_LOCK_KEY);
}

async function lockWith(db: Database, key: number): Promise<() => Promise<void>> {
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let acquired!: () => void;
  let failed!: (error: unknown) => void;
  const ready = new Promise<void>((resolve, reject) => {
    acquired = resolve;
    failed = reject;
  });

  const finished = db
    .transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${key})`);
      acquired();
      await released;
    })
    .catch(failed);

  await ready;
  return async () => {
    release();
    await finished;
  };
}
