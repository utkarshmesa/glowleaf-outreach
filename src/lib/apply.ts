import { getInvite, listInvites, saveInviteIfSeq, logMessage, completeRunIfRunning, type InviteRow } from '@/lib/db';
import { onReply, onTimeout, onDeadline, type Action, type Decision, type InviteStatus } from '@/lib/engine/negotiation';
import { creatorEmail, escalationEmail, summaryEmail, type SummaryRow } from '@/lib/email/format';
import { classifyReply } from '@/lib/ai/classify';
import { sendEmail } from '@/lib/email/send';
import { scheduleInviteTimer, scheduleDeadline } from '@/lib/timers';
import type { FinalStatus } from '@/lib/types';

// The single entry point for change: load → decide (engine) → save with compare-and-set on seq
// → send emails → schedule the next timer. Callers: /api/inbound, /api/runs/[id]/reply, /api/timer.

export type AppEvent = { type: 'reply'; text: string } | { type: 'timer'; seq: number } | { type: 'deadline' };

const MAX_ATTEMPTS = 3;
const replyAddress = (token: string) => `r-${token}@${process.env.INBOUND_DOMAIN}`;
const briefText = (inv: InviteRow) => `${inv.invitation.campaign}\n${inv.invitation.deliverables}`;

/** Gap between first offers, to stay under Resend's per-second rate limit. */
const pace = () => {
  const ms = Number(process.env.EMAIL_PACE_MS ?? 600);
  return Number.isFinite(ms) && ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
};

async function logError(runId: string, inviteId: string | undefined, where: string, e: unknown) {
  console.error(`${where} failed`, e);
  try {
    await logMessage({ runId, inviteId, direction: 'out', kind: 'error', meta: { where, error: e instanceof Error ? e.message : String(e) } });
  } catch {}
}

/** A lost timer only delays an invite; the run deadline still closes it. So log, don't throw. */
async function scheduleTimer(inv: InviteRow, seq: number) {
  try {
    await scheduleInviteTimer(inv.runId, inv.inviteId, seq, inv.fast);
  } catch (e) {
    await logError(inv.runId, inv.inviteId, 'schedule timer', e);
  }
}

async function perform(inv: InviteRow, actions: Action[], seq: number, creatorText: string) {
  let n = 0;
  for (const a of actions) {
    const idempotencyKey = `${inv.runId}:${inv.inviteId}:${seq}:${++n}`;
    if (a.kind === 'email_creator') {
      const e = creatorEmail(a.template, { invitation: inv.invitation, creator: inv.creator, fee: a.fee });
      await sendEmail({ ...e, to: inv.creator.email, replyTo: replyAddress(inv.replyToken), idempotencyKey, runId: inv.runId, inviteId: inv.inviteId, kind: a.template });
    } else {
      const e = escalationEmail(inv.invitation, inv.creator, a.reasons, creatorText);
      await sendEmail({ ...e, to: inv.invitation.manager_email, idempotencyKey, runId: inv.runId, inviteId: inv.inviteId, kind: 'escalation' });
    }
  }
}

/** Sends the first offers and schedules timers plus the run deadline. Safe to call twice. */
export async function startRun(runId: string) {
  const invites = await listInvites(runId);
  if (invites.length === 0) return;
  try {
    await scheduleDeadline(runId, invites[0].fast);
  } catch (e) {
    await logError(runId, undefined, 'schedule deadline', e);
  }
  let first = true;
  for (const inv of invites) {
    try {
      // Claim the invite (seq 0 → 1). If someone already did, it has started.
      if (!(await saveInviteIfSeq(runId, inv.inviteId, inv.state, 0))) continue;
      if (!first) await pace();
      first = false;
      await perform(inv, [{ kind: 'email_creator', template: 'offer', fee: inv.state.currentOffer }], 1, '');
      await scheduleTimer(inv, 1);
    } catch (e) {
      await logError(runId, inv.inviteId, 'start invite', e);
    }
  }
}

export async function applyEvent(runId: string, inviteId: string, ev: AppEvent): Promise<InviteStatus> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const inv = await getInvite(runId, inviteId);
    if (!inv) throw new Error(`unknown invite ${runId}/${inviteId}`);
    if (inv.state.status !== 'OPEN') return inv.state.status; // final: ignore further input
    if (ev.type === 'timer' && ev.seq !== inv.seq) return inv.state.status; // stale timer

    let d: Decision;
    if (ev.type === 'reply') {
      const c = await classifyReply({ text: ev.text, currentOffer: inv.state.currentOffer, pendingConfirm: inv.state.pendingConfirm, campaign: inv.invitation.campaign });
      await logMessage({ runId, inviteId, direction: 'in', kind: 'label', meta: c });
      d = onReply(inv.state, c, inv.creator, briefText(inv));
    } else {
      d = ev.type === 'timer' ? onTimeout(inv.state) : onDeadline(inv.state);
    }

    if (!(await saveInviteIfSeq(runId, inviteId, d.state, inv.seq))) continue; // lost a race: reload and decide again
    const seq = inv.seq + 1;
    await perform(inv, d.actions, seq, ev.type === 'reply' ? ev.text : '');
    if (d.state.status === 'OPEN') await scheduleTimer(inv, seq);
    else {
      try {
        await finishRunIfDone(runId);
      } catch (e) {
        await logError(runId, inviteId, 'finish run', e); // the deadline will finish it
      }
    }
    return d.state.status;
  }
  throw new Error('applyEvent: too many concurrent updates');
}

/** Deadline handler: closes every open invite and sends the summary. Throws if it could not, so QStash retries. */
export async function closeRun(runId: string) {
  for (const inv of await listInvites(runId)) {
    if (inv.state.status !== 'OPEN') continue;
    try {
      await applyEvent(runId, inv.inviteId, { type: 'deadline' });
    } catch (e) {
      await logError(runId, inv.inviteId, 'close invite', e);
    }
  }
  await finishRunIfDone(runId);
  if ((await listInvites(runId)).some((i) => i.state.status === 'OPEN')) throw new Error(`run ${runId} still has open invites`);
}

/** Sends the summary exactly once, when no invite is open. One email per manager, rows in sheet order. */
export async function finishRunIfDone(runId: string) {
  const invites = await listInvites(runId);
  if (invites.length === 0 || invites.some((i) => i.state.status === 'OPEN')) return false;
  const rows: SummaryRow[] = invites.map((i) => ({ inviteId: i.inviteId, status: i.state.status as FinalStatus, fee: i.state.finalFee }));
  if (!(await completeRunIfRunning(runId, summaryEmail(rows).text))) return true; // someone else finished it
  const byManager = new Map<string, SummaryRow[]>();
  invites.forEach((inv, k) => byManager.set(inv.invitation.manager_email, [...(byManager.get(inv.invitation.manager_email) ?? []), rows[k]]));
  for (const [to, list] of byManager) await sendEmail({ ...summaryEmail(list), to, idempotencyKey: `${runId}:summary:${to}`, runId, kind: 'summary' });
  return true;
}
