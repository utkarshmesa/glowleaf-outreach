import { getInvite, logMessage } from '@/lib/db';
import { applyEvent } from '@/lib/apply';

export const maxDuration = 120;

const err = (status: number, code: string, message: string) => Response.json({ ok: false, errors: [{ code, message }] }, { status });

/** Testing / demo tool: feed a creator reply without sending a real email. Off when ALLOW_SIMULATE=false. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (process.env.ALLOW_SIMULATE === 'false') return err(403, 'DISABLED', 'Simulated replies are turned off.');
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body || typeof body.invite_id !== 'string' || typeof body.text !== 'string')
    return err(400, 'BAD_REQUEST', 'Send JSON {"invite_id": "...", "text": "..."}.');
  try {
    const inv = await getInvite(id, body.invite_id);
    if (!inv) return err(404, 'NOT_FOUND', 'No such run or invitation.');
    await logMessage({ runId: id, inviteId: body.invite_id, direction: 'in', kind: 'reply', from: `${inv.creator.email} (simulated)`, body: body.text });
    const status = await applyEvent(id, body.invite_id, { type: 'reply', text: body.text });
    return Response.json({ ok: true, status });
  } catch (e) {
    console.error('simulated reply failed', e);
    return err(500, 'INTERNAL', 'Could not apply the reply.');
  }
}
