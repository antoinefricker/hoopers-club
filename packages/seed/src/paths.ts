import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folder that holds the demo files: `packages/seed/data`. */
export const DATA_DIRECTORY = path.join(fileURLToPath(new URL('..', import.meta.url)), 'data');
