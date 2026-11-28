import { z } from 'zod';

const databaseUrlSchema = z.url({ protocol: /^postgres(ql)?$/ });

/**
 * Validates a PostgreSQL connection string.
 * The error never includes the value, since it may contain a password.
 */
export function parseDatabaseUrl(value: unknown): string {
  const result = databaseUrlSchema.safeParse(value);
  if (!result.success) {
    throw new Error('DATABASE_URL must be a valid postgres:// or postgresql:// URL');
  }
  return result.data;
}
