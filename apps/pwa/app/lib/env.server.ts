import { parseDatabaseUrl } from '@hoopers-club/db';
import { z } from 'zod';

/** An empty value in `.env` (for example `GOOGLE_CLIENT_ID=`) means "not set". */
const optional = <T extends z.ZodType>(type: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), type.optional());

/** Reports the missing variable when only one of two related optional variables is set. */
function requireTogether(
  context: z.RefinementCtx,
  value: Record<string, unknown>,
  first: string,
  second: string,
) {
  const hasFirst = value[first] !== undefined;
  if (hasFirst !== (value[second] !== undefined)) {
    context.addIssue({
      code: 'custom',
      path: [hasFirst ? second : first],
      message: `${first} and ${second} must be set together`,
    });
  }
}

const schema = z
  .object({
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
    MAIL_FROM: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.email().default('no-reply@hoopers-club.local'),
    ),
    // SMTP credentials, needed by Scaleway Transactional Email but not by Mailpit.
    SMTP_USER: optional(z.string().min(1)),
    SMTP_PASSWORD: optional(z.string().min(1)),
    // Google sign-in is enabled when both values are set.
    GOOGLE_CLIENT_ID: optional(z.string().min(1)),
    GOOGLE_CLIENT_SECRET: optional(z.string().min(1)),
    // Object storage of the media library: SeaweedFS locally, Scaleway in production.
    // The endpoint is left out for AWS itself.
    S3_ENDPOINT: optional(z.url()),
    S3_REGION: z.string().min(1),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_PUBLIC_BUCKET: z.string().min(1),
    S3_PRIVATE_BUCKET: z.string().min(1),
    // Where public images are read from: the public bucket locally, the CDN in production.
    S3_PUBLIC_BASE_URL: z.url(),
    S3_FORCE_PATH_STYLE: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z
        .enum(['true', 'false'])
        .default('false')
        .transform((value) => value === 'true'),
    ),
  })
  .superRefine((value, context) => {
    requireTogether(context, value, 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET');
    requireTogether(context, value, 'SMTP_USER', 'SMTP_PASSWORD');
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
