import { verifyTimerRequest } from '@/lib/timers';
import { applyEvent, closeRun } from '@/lib/apply';

export const maxDuration = 300;

// Called by QStash. Any failure returns 500 so QStash retries; the seq check makes retries safe.
export async function POST(req: Request) {
  const v = await verifyTimerRequest(req);
  if (!v.ok) return new Response('bad signature', { status: 401 });
  try {
    if (v.body.kind === 'deadline') await closeRun(v.body.runId);
    else await applyEvent(v.body.runId, v.body.inviteId, { type: 'timer', seq: v.body.seq });
    return Response.json({ ok: true });
  } catch (e) {
    console.error('timer failed', e);
    return Response.json({ ok: false }, { status: 500 });
  }
}
