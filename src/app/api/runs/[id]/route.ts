import { connection } from 'next/server';
import { getRunView } from '@/lib/db';

// Cache Components is on, so `export const dynamic` is not allowed; connection() keeps this per-request.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  try {
    const v = await getRunView(id);
    if (!v) return Response.json({ ok: false, errors: [{ code: 'NOT_FOUND', message: 'No such run.' }] }, { status: 404 });
    return Response.json({
      ok: true,
      run_id: v.run.id,
      status: v.run.status,
      summary_text: v.run.summary_text,
      invitations: v.invites.map((i) => ({
        invite_id: i.inviteId,
        campaign: i.invitation.campaign,
        creator_id: i.creator.creator_id,
        creator_name: i.creator.name,
        status: i.state.status,
        fee: i.state.finalFee,
        offer_on_table: i.state.currentOffer,
        standard_fee: i.creator.standard_fee,
        max_fee: i.creator.max_fee,
      })),
      escalations: v.invites.filter((i) => i.state.status === 'ESCALATED').map((i) => i.inviteId),
      messages: v.messages,
    });
  } catch (e) {
    console.error('run view failed', e);
    return Response.json({ ok: false, errors: [{ code: 'INTERNAL', message: 'Could not load the run.' }] }, { status: 500 });
  }
}
