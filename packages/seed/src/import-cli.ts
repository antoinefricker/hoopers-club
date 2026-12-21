// `make db-seed` runs the base seed, then this: creates the demo from `packages/seed/data`.
import { createDb } from '@hoopers-club/db';
import { parseSeedEnv } from '@hoopers-club/db/seed-admin';

import { assertNotProduction, storageFromEnv } from './env';
import { runImport } from './import';
import { DATA_DIRECTORY } from './paths';
import { parseSeed, readFiles } from './read';

assertNotProduction(process.env, 'The demo import');
const { db, close } = createDb();
try {
  // Everything is read and checked before anything is written.
  const seed = parseSeed(await readFiles(DATA_DIRECTORY));
  const result = await runImport(
    db,
    storageFromEnv(process.env),
    seed,
    parseSeedEnv(process.env).email,
  );
  console.log(
    result.status === 'imported'
      ? `Imported the demo: ${result.pages} pages, ${result.posts} posts, ${result.images} images and ${result.plays} plays.`
      : result.reason,
  );
} finally {
  await close();
}
