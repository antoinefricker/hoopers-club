import { parseDatabaseUrl } from '@hoopers-club/db';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.custom<string>((value) => {
    try {
      parseDatabaseUrl(value);
      return true;
    } catch {
      return false;
    }
  }, 'must be a postgres:// URL'),
  APP_URL: z.url(),
  SESSION_SECRET: z.string().min(32),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
});

export type Env = z.infer<typeof schema>;

/**
 * Validates the environment variables. The error lists variable names only,
 * never values, since they may be secrets.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
    throw new Error(`Invalid environment variables: ${names.join(', ')}. See .env.example.`);
  }
  return result.data;
}

/** Evaluated when the server starts, so a missing variable fails fast. */
export const env = parseEnv(process.env);
