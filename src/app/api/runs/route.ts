import { connection } from 'next/server';
import { listRuns } from '@/lib/db';

/** Recent runs for the home page, newest first. */
export async function GET() {
  await connection();
  try {
    return Response.json({ ok: true, runs: await listRuns(20) });
  } catch (e) {
    console.error('list runs failed', e);
    return Response.json({ ok: false, errors: [{ code: 'INTERNAL', message: 'Could not load runs.' }] }, { status: 500 });
  }
}
