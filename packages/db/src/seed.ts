import { createDb } from './client';
import { parseSeedEnv, seedAdmin, seedDemoAccounts, shouldSeedDemoAccounts } from './seed-admin';

// Seed data: the first account, with the global admin role, and outside production one demo
// account per other level. Scopes, menus and sample content are added by later plans.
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

  if (shouldSeedDemoAccounts(process.env)) {
    for (const { email: demo, account: state, role } of await seedDemoAccounts(db)) {
      console.log(
        `${state === 'created' ? 'Created' : 'Kept'} the demo account ${demo} (${role ?? 'viewer'})`,
      );
    }
  }
} finally {
  await close();
}
