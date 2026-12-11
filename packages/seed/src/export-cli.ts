// `make db-export-seed`: writes the local database to `packages/seed/data`.
import path from 'node:path';

import { createDb } from '@hoopers-club/db';

import { assertNotProduction, storageFromEnv } from './env';
import { buildExport, readThroughUrls, writeFiles } from './export';
import { DATA_DIRECTORY } from './paths';

assertNotProduction(process.env, 'The demo export');
const { db, close } = createDb();
try {
  const files = await buildExport(db, {
    readOriginal: readThroughUrls(storageFromEnv(process.env)),
  });
  await writeFiles(DATA_DIRECTORY, files);
  console.log(`Wrote ${files.size} files to ${path.relative(process.cwd(), DATA_DIRECTORY)}.`);
} finally {
  await close();
}
