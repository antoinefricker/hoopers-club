import { createDb } from '@hoopers-club/db';

import { env } from './env.server';

// Reuse one client across hot reloads in development so pools do not pile up.
const globalForDb = globalThis as typeof globalThis & {
  __hoopersDb?: ReturnType<typeof createDb>;
};

export const database = (globalForDb.__hoopersDb ??= createDb(env.DATABASE_URL));
