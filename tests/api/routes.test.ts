import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ---- mocks ----
const verifyTimerRequest = vi.fn();
const applyEvent = vi.fn(async (..._a: unknown[]) => 'OPEN');
const closeRun = vi.fn(async (..._a: unknown[]) => {});
const db = vi.hoisted(() => ({
  findByReplyToken: vi.fn(async (_t: string): Promise<{ runId: string; inviteId: string } | null> => null),
  findBySubject: vi.fn(async (_i: string, _f: string): Promise<{ runId: string; inviteId: string } | null> => null),
  logMessage: vi.fn(async (_m: Record<string, unknown>) => true),
  getInvite: vi.fn(async (..._a: unknown[]): Promise<unknown> => null),
  getRunView: vi.fn(async (_id: string): Promise<unknown> => null),
  listRuns: vi.fn(async (_n?: number): Promise<unknown[]> => []),
  listConversations: vi.fn(async (_n?: number): Promise<unknown[]> => []),
}));
const webhookVerify = vi.fn();
const receivingGet = vi.fn();

vi.mock('next/server', () => ({ connection: async () => {} }));
vi.mock('@/lib/timers', () => ({ verifyTimerRequest: (r: Request) => verifyTimerRequest(r) }));
vi.mock('@/lib/apply', () => ({ applyEvent: (...a: unknown[]) => applyEvent(...a), closeRun: (...a: unknown[]) => closeRun(...a) }));
vi.mock('@/lib/db', () => db);
vi.mock('resend', () => ({
  Resend: class {
    webhooks = { verify: (o: unknown) => webhookVerify(o) };
    emails = { receiving: { get: (id: string) => receivingGet(id) } };
  },
}));

import { POST as timerPOST } from '@/app/api/timer/route';
import { POST as inboundPOST } from '@/app/api/inbound/route';
import { POST as replyPOST } from '@/app/api/runs/[id]/reply/route';
import { GET as runGET } from '@/app/api/runs/[id]/route';
import { GET as runsGET } from '@/app/api/runs/route';
import { GET as conversationsGET } from '@/app/api/conversations/route';

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  verifyTimerRequest.mockReset();
  applyEvent.mockReset().mockResolvedValue('OPEN');
  closeRun.mockReset().mockResolvedValue(undefined);
  Object.values(db).forEach((f) => f.mockReset());
  db.logMessage.mockResolvedValue(true);
  db.findByReplyToken.mockResolvedValue(null);
  db.findBySubject.mockResolvedValue(null);
  webhookVerify.mockReset();
  receivingGet.mockReset();
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('RESEND_WEBHOOK_SECRET', 'whsec_test');
  vi.stubEnv('ALLOW_SIMULATE', '');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('POST /api/timer', () => {
  const req = () => new Request('https://app.test/api/timer', { method: 'POST', body: '{}' });
  it('rejects an unsigned call with 401 and does nothing', async () => {
    verifyTimerRequest.mockResolvedValue({ ok: false });
    expect((await timerPOST(req())).status).toBe(401);
    expect(applyEvent).not.toHaveBeenCalled();
    expect(closeRun).not.toHaveBeenCalled();
  });
  it('invite timer → applyEvent with its seq', async () => {
    verifyTimerRequest.mockResolvedValue({ ok: true, body: { kind: 'timer', runId: 'r1', inviteId: 'INV-001', seq: 3 } });
    expect((await timerPOST(req())).status).toBe(200);
    expect(applyEvent).toHaveBeenCalledWith('r1', 'INV-001', { type: 'timer', seq: 3 });
  });
  it('deadline → closeRun', async () => {
    verifyTimerRequest.mockResolvedValue({ ok: true, body: { kind: 'deadline', runId: 'r1' } });
    expect((await timerPOST(req())).status).toBe(200);
    expect(closeRun).toHaveBeenCalledWith('r1');
  });
  it('a failure returns 500 so QStash retries (the seq check makes retries safe)', async () => {
    verifyTimerRequest.mockResolvedValue({ ok: true, body: { kind: 'deadline', runId: 'r1' } });
    closeRun.mockRejectedValue(new Error('db down'));
    expect((await timerPOST(req())).status).toBe(500);
  });
});

describe('POST /api/inbound', () => {
  const req = () =>
    new Request('https://app.test/api/inbound', {
      method: 'POST',
      body: '{"type":"email.received"}',
      headers: { 'svix-id': 'msg_1', 'svix-timestamp': '1796111000', 'svix-signature': 'v1,abc' },
    });
  const received = (over: Record<string, unknown> = {}) => ({
    data: {
      id: 'em_1',
      from: 'Riya Kapoor <Riya@Creators.in>',
      to: ['r-abc123@mail.glowleaf.in'],
      received_for: ['r-abc123@mail.glowleaf.in'],
      subject: 'Re: [INV-001] Collaboration offer: Glow Serum Launch',
      text: 'Yes, 12k works.\n\nOn Tue, 1 Dec 2026 at 10:00, Glowleaf <x@y.z> wrote:\n> Hi',
      html: null,
      ...over,
    },
    error: null,
  });
  beforeEach(() => {
    webhookVerify.mockReturnValue({ type: 'email.received', data: { email_id: 'em_1' } });
  });

  it('bad signature → 401, nothing applied', async () => {
    webhookVerify.mockImplementation(() => {
      throw new Error('invalid signature');
    });
    expect((await inboundPOST(req())).status).toBe(401);
    expect(applyEvent).not.toHaveBeenCalled();
  });
  it('passes the svix headers and secret to verify', async () => {
    receivingGet.mockResolvedValue(received());
    await inboundPOST(req());
    expect(webhookVerify).toHaveBeenCalledWith({
      payload: '{"type":"email.received"}',
      headers: { id: 'msg_1', timestamp: '1796111000', signature: 'v1,abc' },
      webhookSecret: 'whsec_test',
    });
  });
  it('other event types are acknowledged and ignored', async () => {
    webhookVerify.mockReturnValue({ type: 'email.delivered', data: { email_id: 'em_1' } });
    expect((await inboundPOST(req())).status).toBe(200);
    expect(receivingGet).not.toHaveBeenCalled();
  });
  it('matches by reply token, strips quoted history, logs, then applies', async () => {
    receivingGet.mockResolvedValue(received());
    db.findByReplyToken.mockResolvedValue({ runId: 'r1', inviteId: 'INV-001' });
    expect((await inboundPOST(req())).status).toBe(200);
    expect(receivingGet).toHaveBeenCalledWith('em_1');
    expect(db.findByReplyToken).toHaveBeenCalledWith('abc123');
    expect(db.logMessage).toHaveBeenCalledWith(expect.objectContaining({ runId: 'r1', inviteId: 'INV-001', direction: 'in', kind: 'reply', from: 'riya@creators.in', body: 'Yes, 12k works.', externalId: 'em_1' }));
    expect(applyEvent).toHaveBeenCalledWith('r1', 'INV-001', { type: 'reply', text: 'Yes, 12k works.' });
  });
  it('falls back to [INV-xxx] in the subject plus the sender', async () => {
    receivingGet.mockResolvedValue(received({ to: ['outreach@mail.glowleaf.in'], received_for: ['outreach@mail.glowleaf.in'] }));
    db.findBySubject.mockResolvedValue({ runId: 'r2', inviteId: 'INV-001' });
    await inboundPOST(req());
    expect(db.findBySubject).toHaveBeenCalledWith('INV-001', 'riya@creators.in');
    expect(applyEvent).toHaveBeenCalledWith('r2', 'INV-001', expect.anything());
  });
  it('uses html when there is no text part', async () => {
    receivingGet.mockResolvedValue(received({ text: null, html: '<p>No thanks</p>' }));
    db.findByReplyToken.mockResolvedValue({ runId: 'r1', inviteId: 'INV-001' });
    await inboundPOST(req());
    expect(applyEvent).toHaveBeenCalledWith('r1', 'INV-001', { type: 'reply', text: 'No thanks' });
  });
  it('an out-of-office auto-reply is logged but never applied', async () => {
    receivingGet.mockResolvedValue(received({ subject: 'Automatic reply: [INV-001] Paid collaboration with Glowleaf', headers: { 'Auto-Submitted': 'auto-replied' } }));
    db.findByReplyToken.mockResolvedValue({ runId: 'r1', inviteId: 'INV-001' });
    expect((await inboundPOST(req())).status).toBe(200);
    expect(db.logMessage).toHaveBeenCalledWith(expect.objectContaining({ kind: 'auto_reply', meta: { ignored: 'Auto-Submitted: auto-replied' } }));
    expect(applyEvent).not.toHaveBeenCalled();
  });
  it('a bounce from mailer-daemon is never applied', async () => {
    receivingGet.mockResolvedValue(received({ from: 'Mail Delivery Subsystem <mailer-daemon@googlemail.com>' }));
    db.findByReplyToken.mockResolvedValue({ runId: 'r1', inviteId: 'INV-001' });
    await inboundPOST(req());
    expect(applyEvent).not.toHaveBeenCalled();
  });
  it('a duplicate webhook delivery is not applied twice', async () => {
    receivingGet.mockResolvedValue(received());
    db.findByReplyToken.mockResolvedValue({ runId: 'r1', inviteId: 'INV-001' });
    db.logMessage.mockResolvedValue(false);
    expect((await inboundPOST(req())).status).toBe(200);
    expect(applyEvent).not.toHaveBeenCalled();
  });
  it('an unmatched email is logged and acknowledged', async () => {
    receivingGet.mockResolvedValue(received({ to: ['hello@mail.glowleaf.in'], received_for: [], subject: 'hi' }));
    expect((await inboundPOST(req())).status).toBe(200);
    expect(db.logMessage).toHaveBeenCalledWith(expect.objectContaining({ runId: 'unmatched' }));
    expect(applyEvent).not.toHaveBeenCalled();
  });
  it('an apply failure is logged but still acknowledged (no webhook retry storm)', async () => {
    receivingGet.mockResolvedValue(received());
    db.findByReplyToken.mockResolvedValue({ runId: 'r1', inviteId: 'INV-001' });
    applyEvent.mockRejectedValue(new Error('boom'));
    expect((await inboundPOST(req())).status).toBe(200);
  });
  it('missing webhook secret → 401, never a crash', async () => {
    vi.stubEnv('RESEND_WEBHOOK_SECRET', '');
    expect((await inboundPOST(req())).status).toBe(401);
  });
});

describe('POST /api/runs/[id]/reply', () => {
  const req = (body: unknown) => new Request('https://app.test/api/runs/r1/reply', { method: 'POST', body: JSON.stringify(body) });
  it('applies a simulated reply and returns the new status', async () => {
    db.getInvite.mockResolvedValue({ creator: { email: 'riya@creators.in' } });
    applyEvent.mockResolvedValue('CONFIRMED');
    const res = await replyPOST(req({ invite_id: 'INV-001', text: 'yes' }), ctx('r1'));
    expect(await res.json()).toEqual({ ok: true, status: 'CONFIRMED' });
    expect(db.logMessage).toHaveBeenCalledWith(expect.objectContaining({ runId: 'r1', inviteId: 'INV-001', direction: 'in', kind: 'reply', body: 'yes' }));
  });
  it('bad body → 400; unknown invite → 404', async () => {
    expect((await replyPOST(req({ text: 'yes' }), ctx('r1'))).status).toBe(400);
    expect((await replyPOST(new Request('https://app.test/x', { method: 'POST', body: 'not json' }), ctx('r1'))).status).toBe(400);
    expect((await replyPOST(req({ invite_id: 'INV-9', text: 'yes' }), ctx('r1'))).status).toBe(404);
  });
  it('ALLOW_SIMULATE=false turns it off', async () => {
    vi.stubEnv('ALLOW_SIMULATE', 'false');
    expect((await replyPOST(req({ invite_id: 'INV-001', text: 'yes' }), ctx('r1'))).status).toBe(403);
    expect(applyEvent).not.toHaveBeenCalled();
  });
});

describe('GET /api/runs/[id]', () => {
  it('unknown run → 404', async () => {
    expect((await runGET(new Request('https://app.test/api/runs/x'), ctx('x'))).status).toBe(404);
  });
  it('returns run, invitations, escalations and messages', async () => {
    db.getRunView.mockResolvedValue({
      run: { id: 'r1', status: 'running', summary_text: null },
      invites: [
        { inviteId: 'INV-001', invitation: { campaign: 'Glow Serum Launch' }, creator: { creator_id: 'C001', name: 'Riya', standard_fee: 10000, max_fee: 14000 }, state: { status: 'ESCALATED', finalFee: null, currentOffer: 10000 } },
      ],
      messages: [{ kind: 'offer' }],
    });
    const body = await (await runGET(new Request('https://app.test/api/runs/r1'), ctx('r1'))).json();
    expect(body).toEqual({
      ok: true,
      run_id: 'r1',
      status: 'running',
      summary_text: null,
      invitations: [{ invite_id: 'INV-001', campaign: 'Glow Serum Launch', creator_id: 'C001', creator_name: 'Riya', status: 'ESCALATED', fee: null, offer_on_table: 10000, standard_fee: 10000, max_fee: 14000 }],
      escalations: ['INV-001'],
      messages: [{ kind: 'offer' }],
    });
  });
});

describe('GET /api/runs and /api/conversations', () => {
  it('lists runs', async () => {
    db.listRuns.mockResolvedValue([{ run_id: 'r1', total: 5 }]);
    expect(await (await runsGET()).json()).toEqual({ ok: true, runs: [{ run_id: 'r1', total: 5 }] });
  });
  it('lists conversations', async () => {
    db.listConversations.mockResolvedValue([{ run_id: 'r1', invite_id: 'INV-001', replies: 1 }]);
    expect(await (await conversationsGET()).json()).toEqual({ ok: true, conversations: [{ run_id: 'r1', invite_id: 'INV-001', replies: 1 }] });
  });
  it('a database failure is a 500 JSON error, not a crash', async () => {
    db.listRuns.mockRejectedValue(new Error('db down'));
    db.listConversations.mockRejectedValue(new Error('db down'));
    expect((await runsGET()).status).toBe(500);
    expect((await conversationsGET()).status).toBe(500);
  });
});
