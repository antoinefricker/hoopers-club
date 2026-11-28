import { database } from '~/lib/db.server';

/** Liveness and database check, used by local checks, CI and the hosting platform. */
export async function loader() {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    await database.pool.query('select 1');
    return Response.json({ status: 'ok', database: 'ok' }, { headers });
  } catch {
    return Response.json({ status: 'error', database: 'unreachable' }, { status: 503, headers });
  }
}
