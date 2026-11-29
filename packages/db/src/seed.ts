import { createDb } from './client';
import { parseSeedEnv, seedAdmin } from './seed-admin';

// Seed data: the first account, with the global admin role. Scopes, menus and sample content are added by later plans.
const { db, close } = createDb();

try {
  const input = parseSeedEnv(process.env);
  const { account, admin } = await seedAdmin(db, input);
  const email = input.email.toLowerCase();
  console.log(
    account === 'created'
      ? `Created the first account: ${email}`
      : `The account ${email} already exists.`,
  );
  console.log(
    admin === 'granted'
      ? `Gave the admin role to ${email}`
      : `${email} already has the admin role, nothing to do.`,
  );
} finally {
  await close();
}
