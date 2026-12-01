import { neon } from '@neondatabase/serverless';
import { customAlphabet } from 'nanoid';
import type { Roster, Invitation, Creator } from '@/lib/types';
import { initialState, type InviteState } from '@/lib/engine/negotiation';

// Neon over HTTP: no pool, no ORM. Each call reads DATABASE_URL so a missing value fails the query, not the import.
const sql = () => neon(process.env.DATABASE_URL!);
const id = customAlphabet('abcdefghijkmnpqrstuvwxyz23456789', 10);

export type InviteRow = {
  runId: string;
  inviteId: string;
  position: number;
  replyToken: string;
  invitation: Invitation;
  creator: Creator;
  state: InviteState;
  seq: number;
  fast: boolean;
};

type Raw = Record<string, unknown>;
const toRow = (r: Raw): InviteRow => ({
  runId: r.run_id as string,
  inviteId: r.invite_id as string,
  position: r.position as number,
  replyToken: r.reply_token as string,
  invitation: r.invitation as Invitation,
  creator: r.creator as Creator,
  state: r.state as InviteState,
  seq: r.seq as number,
  fast: r.fast as boolean,
});

/** Creates the run and every invite in one transaction, so a failure never leaves a half-created run. */
export async function createRun(roster: Roster, opts: { fast: boolean }) {
  const q = sql();
  const runId = id();
  const byId = new Map(roster.creators.map((c) => [c.creator_id, c]));
  await q.transaction((tx) => [
    tx`insert into runs (id, fast) values (${runId}, ${opts.fast})`,
    ...roster.invitations.map((inv, position) => {
      const creator = byId.get(inv.creator_id)!;
      return tx`insert into invites (run_id, invite_id, position, reply_token, invitation, creator, state)
                values (${runId}, ${inv.invite_id}, ${position}, ${id() + id()}, ${JSON.stringify(inv)}::jsonb,
                        ${JSON.stringify(creator)}::jsonb, ${JSON.stringify(initialState(creator).state)}::jsonb)`;
    }),
  ]);
  return { runId };
}

export async function getInvite(runId: string, inviteId: string) {
  const r = await sql()`select i.*, r.fast from invites i join runs r on r.id = i.run_id
                        where i.run_id = ${runId} and i.invite_id = ${inviteId}`;
  return r[0] ? toRow(r[0]) : null;
}

export async function listInvites(runId: string) {
  const r = await sql()`select i.*, r.fast from invites i join runs r on r.id = i.run_id
                        where i.run_id = ${runId} order by i.position`;
  return r.map(toRow);
}

/** Compare-and-set: saves only if nobody else saved since `expectSeq` was read. Sets seq = expectSeq + 1. */
export async function saveInviteIfSeq(runId: string, inviteId: string, state: InviteState, expectSeq: number) {
  const r = await sql()`update invites set state = ${JSON.stringify(state)}::jsonb, seq = ${expectSeq + 1},
                        status = ${state.status}, final_fee = ${state.finalFee}
                        where run_id = ${runId} and invite_id = ${inviteId} and seq = ${expectSeq} returning 1`;
  return r.length === 1;
}

export async function findByReplyToken(token: string) {
  const r = await sql()`select run_id, invite_id from invites where reply_token = ${token}`;
  return r[0] ? { runId: r[0].run_id as string, inviteId: r[0].invite_id as string } : null;
}

/** Fallback match on "[INV-001]" + sender. Prefers an open invite, then the newest run. */
export async function findBySubject(inviteId: string, fromEmail: string) {
  const r = await sql()`select i.run_id, i.invite_id from invites i join runs r on r.id = i.run_id
                        where i.invite_id = ${inviteId} and lower(i.creator->>'email') = ${fromEmail.toLowerCase()}
                        order by (i.status = 'OPEN') desc, r.created_at desc limit 1`;
  return r[0] ? { runId: r[0].run_id as string, inviteId: r[0].invite_id as string } : null;
}

export type MessageLog = {
  runId: string;
  inviteId?: string;
  direction: 'in' | 'out';
  kind: string;
  to?: string;
  from?: string;
  subject?: string;
  body?: string;
  meta?: unknown;
  delivered?: boolean;
  externalId?: string;
};

/** Returns false if a message with this externalId was already logged (duplicate webhook). */
export async function logMessage(m: MessageLog) {
  const r = await sql()`insert into messages (run_id, invite_id, direction, kind, to_addr, from_addr, subject, body, meta, delivered, external_id)
    values (${m.runId}, ${m.inviteId ?? null}, ${m.direction}, ${m.kind}, ${m.to ?? null}, ${m.from ?? null}, ${m.subject ?? null},
            ${m.body ?? null}, ${m.meta ? JSON.stringify(m.meta) : null}::jsonb, ${m.delivered ?? null}, ${m.externalId ?? null})
    on conflict (external_id) do nothing returning id`;
  return r.length === 1;
}

/** True only for the one caller that flips the run to complete (so the summary is sent once). */
export async function completeRunIfRunning(runId: string, summaryText: string) {
  const r = await sql()`update runs set status = 'complete', summary_text = ${summaryText}
                        where id = ${runId} and status = 'running' returning 1`;
  return r.length === 1;
}

export async function getRunView(runId: string) {
  const q = sql();
  const [run] = await q`select * from runs where id = ${runId}`;
  if (!run) return null;
  const invites = await listInvites(runId);
  const messages = await q`select invite_id, direction, kind, to_addr, from_addr, subject, body, meta, delivered, created_at
                           from messages where run_id = ${runId} order by created_at, id`;
  return { run, invites, messages };
}

export type RunView = NonNullable<Awaited<ReturnType<typeof getRunView>>>;

export type RunSummary = {
  run_id: string;
  created_at: string;
  status: string;
  campaign: string | null;
  total: number;
  open: number;
  confirmed: number;
  declined: number;
  no_response: number;
  escalated: number;
  test: boolean;
};

/** Recent runs, newest first, with counts per status. `test` is true when every creator is on a reserved test domain. */
export async function listRuns(limit = 20): Promise<RunSummary[]> {
  const r = await sql()`
    select r.id as run_id, r.created_at, r.status,
           min(i.invitation->>'campaign') as campaign,
           count(i.*)::int as total,
           count(*) filter (where i.status = 'OPEN')::int as open,
           count(*) filter (where i.status = 'CONFIRMED')::int as confirmed,
           count(*) filter (where i.status = 'DECLINED')::int as declined,
           count(*) filter (where i.status = 'NO_RESPONSE')::int as no_response,
           count(*) filter (where i.status = 'ESCALATED')::int as escalated,
           bool_and(lower(i.creator->>'email') ~ '@([^@]+\\.)?(example\\.(com|org|net)|test|example|invalid|localhost)$') as test
    from runs r join invites i on i.run_id = r.id
    group by r.id order by r.created_at desc limit ${limit}`;
  return r as RunSummary[];
}

export type ConversationSummary = {
  run_id: string;
  invite_id: string;
  creator_name: string;
  creator_email: string;
  campaign: string;
  status: string;
  final_fee: number | null;
  run_at: string;
  last_direction: 'in' | 'out' | null;
  last_kind: string | null;
  last_subject: string | null;
  last_body: string | null;
  last_at: string | null;
  sent: number;
  replies: number;
  test: boolean;
};

/** One row per invitation thread across runs, ordered by its latest email. Labels and errors are not emails. */
export async function listConversations(limit = 100): Promise<ConversationSummary[]> {
  const r = await sql()`
    select i.run_id, i.invite_id,
           i.creator->>'name' as creator_name, lower(i.creator->>'email') as creator_email,
           i.invitation->>'campaign' as campaign, i.status, i.final_fee, r.created_at as run_at,
           m.direction as last_direction, m.kind as last_kind, m.subject as last_subject,
           left(m.body, 240) as last_body, m.created_at as last_at,
           (select count(*)::int from messages x where x.run_id = i.run_id and x.invite_id = i.invite_id
              and x.direction = 'out' and x.kind <> 'error') as sent,
           (select count(*)::int from messages x where x.run_id = i.run_id and x.invite_id = i.invite_id
              and x.direction = 'in' and x.kind in ('reply', 'auto_reply')) as replies,
           lower(i.creator->>'email') ~ '@([^@]+\\.)?(example\\.(com|org|net)|test|example|invalid|localhost)$' as test
    from invites i join runs r on r.id = i.run_id
    left join lateral (
      select direction, kind, subject, body, created_at from messages x
      where x.run_id = i.run_id and x.invite_id = i.invite_id and x.kind not in ('label', 'error')
      order by created_at desc, id desc limit 1
    ) m on true
    order by coalesce(m.created_at, r.created_at) desc limit ${limit}`;
  return r as ConversationSummary[];
}
