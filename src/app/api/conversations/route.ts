import { connection } from 'next/server';
import { listConversations } from '@/lib/db';

/** Every invitation thread across runs, latest email first. Open one with GET /api/runs/:run_id. */
export async function GET() {
  await connection();
  try {
    return Response.json({ ok: true, conversations: await listConversations(150) });
  } catch (e) {
    console.error('list conversations failed', e);
    return Response.json({ ok: false, errors: [{ code: 'INTERNAL', message: 'Could not load conversations.' }] }, { status: 500 });
  }
}
