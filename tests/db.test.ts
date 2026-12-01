// Runs against a real Postgres only when TEST_DATABASE_URL is set (use a Neon branch, not production data):
//   TEST_DATABASE_URL=postgres://... npx vitest run tests/db.test.ts
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';
import * as db from '@/lib/db';

const URL = process.env.TEST_DATABASE_URL;

const roster = {
  creators: [
    { creator_id: 'C001', name: 'Riya Kapoor', email: 'Riya@Creators.in', niche: 'Skincare', standard_fee: 10000, max_fee: 14000 },
    { creator_id: 'C002', name: 'Sam', email: 'sam@creators.in', niche: 'Beauty', standard_fee: 8000, max_fee: 9000 },
  ],
  invitations: [
    { invite_id: 'INV-002', creator_id: 'C002', campaign: 'Glow', deliverables: '1 Reel', post_deadline: '2026-12-15', manager_email: 'm@x.com' },
    { invite_id: 'INV-001', creator_id: 'C001', campaign: 'Glow', deliverables: '1 Reel', post_deadline: '2026-12-15', manager_email: 'm@x.com' },
  ],
};

describe.skipIf(!URL)('db (live Postgres)', () => {
  const runs: string[] = [];
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', URL!);
    const q = neon(URL!);
    // Strip comments before splitting: a comment may itself contain ";".
    const ddl = readFileSync(path.resolve(__dirname, '../db/schema.sql'), 'utf8')
      .replace(/--.*$/gm, '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const s of ddl) await q.query(s);
  });
  afterAll(async () => {
    const q = neon(URL!);
    for (const r of runs) {
      await q`delete from messages where run_id = ${r}`;
      await q`delete from invites where run_id = ${r}`;
      await q`delete from runs where id = ${r}`;
    }
    vi.unstubAllEnvs();
  });

  it('creates a run with invites in sheet order and initial state', async () => {
    const { runId } = await db.createRun(roster, { fast: true });
    runs.push(runId);
    const list = await db.listInvites(runId);
    expect(list.map((i) => i.inviteId)).toEqual(['INV-002', 'INV-001']);
    expect(list[1]).toMatchObject({ seq: 0, fast: true, state: { status: 'OPEN', currentOffer: 10000 } });
    expect(list[0].replyToken).toHaveLength(20);
    expect(await db.findByReplyToken(list[1].replyToken)).toEqual({ runId, inviteId: 'INV-001' });
  });

  it('compare-and-set on seq: only one of two concurrent saves wins', async () => {
    const { runId } = await db.createRun(roster, { fast: false });
    runs.push(runId);
    const inv = (await db.getInvite(runId, 'INV-001'))!;
    const a = { ...inv.state, status: 'CONFIRMED' as const, finalFee: 12000 };
    const b = { ...inv.state, status: 'DECLINED' as const };
    const results = await Promise.all([db.saveInviteIfSeq(runId, 'INV-001', a, 0), db.saveInviteIfSeq(runId, 'INV-001', b, 0)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    const after = (await db.getInvite(runId, 'INV-001'))!;
    expect(after.seq).toBe(1);
    expect(await db.saveInviteIfSeq(runId, 'INV-001', a, 0)).toBe(false);
  });

  it('finds an invite by subject id + sender, case-insensitively', async () => {
    const { runId } = await db.createRun(roster, { fast: false });
    runs.push(runId);
    expect(await db.findBySubject('INV-001', 'riya@CREATORS.in')).toEqual({ runId, inviteId: 'INV-001' });
    expect(await db.findBySubject('INV-001', 'someone@else.com')).toBeNull();
  });

  it('dedupes messages by externalId', async () => {
    const { runId } = await db.createRun(roster, { fast: false });
    runs.push(runId);
    const m = { runId, inviteId: 'INV-001', direction: 'in' as const, kind: 'reply', externalId: `ext-${runId}` };
    expect(await db.logMessage(m)).toBe(true);
    expect(await db.logMessage(m)).toBe(false);
    expect(await db.logMessage({ runId, direction: 'out', kind: 'offer' })).toBe(true);
  });

  it('completes a run exactly once', async () => {
    const { runId } = await db.createRun(roster, { fast: false });
    runs.push(runId);
    expect(await db.completeRunIfRunning(runId, 'INV-001 | NO_RESPONSE | -')).toBe(true);
    expect(await db.completeRunIfRunning(runId, 'x')).toBe(false);
    const view = (await db.getRunView(runId))!;
    expect(view.run).toMatchObject({ status: 'complete', summary_text: 'INV-001 | NO_RESPONSE | -' });
    expect(await db.getRunView('nope')).toBeNull();
  });

  it('lists runs newest first with counts per status', async () => {
    const { runId } = await db.createRun(roster, { fast: false });
    runs.push(runId);
    const inv = (await db.getInvite(runId, 'INV-001'))!;
    await db.saveInviteIfSeq(runId, 'INV-001', { ...inv.state, status: 'CONFIRMED', finalFee: 12000 }, 0);
    const list = await db.listRuns(5);
    expect(list[0]).toMatchObject({ run_id: runId, status: 'running', campaign: 'Glow', total: 2, open: 1, confirmed: 1, test: false });
  });

  it('lists conversations with the latest email, counts, and labels left out', async () => {
    const { runId } = await db.createRun(roster, { fast: false });
    runs.push(runId);
    await db.logMessage({ runId, inviteId: 'INV-001', direction: 'out', kind: 'offer', subject: '[INV-001] Offer', body: 'Hi Riya' });
    await db.logMessage({ runId, inviteId: 'INV-001', direction: 'in', kind: 'reply', subject: 'Re: [INV-001] Offer', body: 'Can you do 12k?' });
    await db.logMessage({ runId, inviteId: 'INV-001', direction: 'in', kind: 'label', meta: { intent: 'counter' } });
    const rows = (await db.listConversations(20)).filter((c) => c.run_id === runId);
    const riya = rows.find((c) => c.invite_id === 'INV-001')!;
    expect(riya).toMatchObject({ creator_name: 'Riya Kapoor', creator_email: 'riya@creators.in', campaign: 'Glow', sent: 1, replies: 1, last_direction: 'in', last_kind: 'reply', last_body: 'Can you do 12k?', test: false });
    expect(rows.find((c) => c.invite_id === 'INV-002')).toMatchObject({ sent: 0, replies: 0, last_kind: null });
  });
});
