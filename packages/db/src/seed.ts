import { createDb } from './client';
import { parseSeedEnv, seedAdmin } from './seed-admin';

// Seed data: the first account. Scopes, menus and sample content are added by later plans.
const { db, close } = createDb();

try {
  const input = parseSeedEnv(process.env);
  const result = await seedAdmin(db, input);
  console.log(
    result === 'created'
      ? `Created the first account: ${input.email.toLowerCase()}`
      : `The account ${input.email.toLowerCase()} already exists, nothing to do.`,
  );
} finally {
  await close();
}
