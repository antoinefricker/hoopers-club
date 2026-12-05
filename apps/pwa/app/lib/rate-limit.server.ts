import { database } from './db.server';

/** What the limiter needs from the database: a way to run one query. */
export type QueryRunner = {
  query: (text: string, values: unknown[]) => Promise<{ rows: { count: number }[] }>;
};

export type RateLimit = {
  /** How long a counter lasts, in seconds. */
  window: number;
  /** How many requests are allowed in a window. */
  max: number;
};

/**
 * Counts a request against `key` and says whether it is allowed. The counters live in the
 * `rate_limit` table that Better Auth uses, so they hold across restarts and replicas. A key
 * that has been quiet for a whole window starts again from one.
 */
export async function isAllowed(
  runner: QueryRunner,
  key: string,
  { window, max }: RateLimit,
  now = Date.now(),
): Promise<boolean> {
  const result = await runner.query(
    `insert into rate_limit (id, key, count, last_request)
     values (gen_random_uuid()::text, $1, 1, $2)
     on conflict (key) do update set
       count = case when rate_limit.last_request < $3 then 1 else rate_limit.count + 1 end,
       last_request = $2
     returning count`,
    [key, now, now - window * 1000],
  );
  const count = result.rows[0]?.count ?? 1;
  return count <= max;
}

/**
 * The address of the client, as the reverse proxy reports it. The proxy must overwrite this
 * header: see "Authentication" in the kickoff. Without it every client shares one counter.
 */
export function clientAddress(request: Request): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

/** Counts a request against the shared database and throws a 429 when there are too many. */
export async function limitRequests(request: Request, name: string, limit: RateLimit) {
  const allowed = await isAllowed(database.pool, `${name}|${clientAddress(request)}`, limit);
  if (!allowed) {
    throw new Response('Too Many Requests', {
      status: 429,
      statusText: 'Too Many Requests',
      headers: { 'Retry-After': String(limit.window) },
    });
  }
}
