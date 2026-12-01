import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { InviteRow, MessageLog } from '@/lib/db';
import { initialState, type Classification } from '@/lib/engine/negotiation';

// ---- in-memory stand-ins for db, send, timers, classify ----
const store = {
  invites: new Map<string, InviteRow>(),
  runs: new Map<string, { status: string; summary: string | null }>(),
  messages: [] as MessageLog[],
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const key = (r: string, i: string) => `${r}/${i}`;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

vi.mock('@/lib/db', () => ({
  getInvite: async (r: string, i: string) => {
    await tick();
    const v = store.invites.get(key(r, i));
    return v ? clone(v) : null;
  },
  listInvites: async (r: string) => {
    await tick();
    return [...store.invites.values()].filter((v) => v.runId === r).sort((a, b) => a.position - b.position).map(clone);
  },
  saveInviteIfSeq: async (r: string, i: string, state: InviteRow['state'], expectSeq: number) => {
    await tick();
    const v = store.invites.get(key(r, i));
    if (!v || v.seq !== expectSeq) return false;
    store.invites.set(key(r, i), { ...v, state: clone(state), seq: expectSeq + 1 });
    return true;
  },
  logMessage: async (m: MessageLog) => {
    store.messages.push(m);
    return true;
  },
  completeRunIfRunning: async (r: string, summary: string) => {
    await tick();
    const run = store.runs.get(r)!;
    if (run.status !== 'running') return false;
    store.runs.set(r, { status: 'complete', summary });
    return true;
  },
}));

const sendEmail = vi.fn(async (_m: { to: string; subject: string; text: string; kind: string; idempotencyKey: string; replyTo?: string }) => ({ delivered: true }));
vi.mock('@/lib/email/send', () => ({ sendEmail: (m: Parameters<typeof sendEmail>[0]) => sendEmail(m) }));

const scheduleInviteTimer = vi.fn(async (..._a: unknown[]) => {});
const scheduleDeadline = vi.fn(async (..._a: unknown[]) => {});
vi.mock('@/lib/timers', () => ({
  scheduleInviteTimer: (...a: unknown[]) => scheduleInviteTimer(...a),
  scheduleDeadline: (...a: unknown[]) => scheduleDeadline(...a),
}));

const classifyReply = vi.fn(async (_i: { text: string }): Promise<Classification> => ({ intent: 'unclear', fee: null, extraRequests: [] }));
vi.mock('@/lib/ai/classify', () => ({ classifyReply: (i: { text: string }) => classifyReply(i) }));

import { startRun, applyEvent, closeRun, finishRunIfDone } from '@/lib/apply';

// ---- fixtures ----
const creators = [
  { creator_id: 'C001', name: 'Riya Kapoor', email: 'riya@creators.in', niche: 'Skincare', standard_fee: 10000, max_fee: 14000 },
  { creator_id: 'C002', name: 'Sam Rao', email: 'sam@creators.in', niche: 'Beauty', standard_fee: 8000, max_fee: 9000 },
];
function seed(runId = 'run1', n = 2) {
  store.runs.set(runId, { status: 'running', summary: null });
  for (let k = 0; k < n; k++) {
    const c = creators[k];
    const inviteId = `INV-00${k + 1}`;
    store.invites.set(key(runId, inviteId), {
      runId,
      inviteId,
      position: k,
      replyToken: `tok${k}`,
      invitation: { invite_id: inviteId, creator_id: c.creator_id, campaign: 'Glow Serum Launch', deliverables: '1 Reel and 2 Stories', post_deadline: '2026-12-15', manager_email: 'manager@glowleaf.in' },
      creator: c,
      state: initialState(c).state,
      seq: 0,
      fast: false,
    });
  }
}
const inv = (i: string, r = 'run1') => store.invites.get(key(r, i))!;
const sent = (kind?: string) => sendEmail.mock.calls.map((c) => c[0]).filter((m) => !kind || m.kind === kind);
const label = (intent: Classification['intent'], fee: number | null = null, extraRequests: Classification['extraRequests'] = []) =>
  classifyReply.mockResolvedValueOnce({ intent, fee, extraRequests });

beforeEach(() => {
  store.invites.clear();
  store.runs.clear();
  store.messages = [];
  sendEmail.mockClear();
  scheduleInviteTimer.mockReset().mockResolvedValue(undefined);
  scheduleDeadline.mockReset().mockResolvedValue(undefined);
  classifyReply.mockReset().mockResolvedValue({ intent: 'unclear', fee: null, extraRequests: [] });
  vi.stubEnv('INBOUND_DOMAIN', 'mail.glowleaf.in');
  vi.stubEnv('EMAIL_PACE_MS', '0');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('startRun', () => {
  it('sends one offer per invite at standard fee with a per-invite reply address, schedules timers and the deadline', async () => {
    seed();
    await startRun('run1');
    const offers = sent('offer');
    expect(offers.map((m) => m.to)).toEqual(['riya@creators.in', 'sam@creators.in']);
    expect(offers[0].subject).toBe('[INV-001] Paid collaboration with Glowleaf: Glow Serum Launch');
    expect(offers[0].text).toContain('INR 10000');
    expect(offers[0].replyTo).toBe('r-tok0@mail.glowleaf.in');
    expect(scheduleDeadline).toHaveBeenCalledWith('run1', false);
    expect(scheduleInviteTimer).toHaveBeenCalledWith('run1', 'INV-001', 1, false);
    expect(inv('INV-001').seq).toBe(1);
  });
  it('is idempotent: a second start sends nothing', async () => {
    seed();
    await startRun('run1');
    sendEmail.mockClear();
    await startRun('run1');
    expect(sent()).toEqual([]);
  });
  it('keeps going when timers fail, and logs the error', async () => {
    seed();
    scheduleDeadline.mockRejectedValue(new Error('qstash down'));
    scheduleInviteTimer.mockRejectedValue(new Error('qstash down'));
    await startRun('run1');
    expect(sent('offer')).toHaveLength(2);
    expect(store.messages.filter((m) => m.kind === 'error').length).toBeGreaterThanOrEqual(3);
  });
});

describe('applyEvent', () => {
  it('reply within max: agree pending, then yes confirms and sends confirmation', async () => {
    seed('run1', 1);
    await startRun('run1');
    label('counter', 12000);
    expect(await applyEvent('run1', 'INV-001', { type: 'reply', text: 'can you do 12k?' })).toBe('OPEN');
    label('accept');
    expect(await applyEvent('run1', 'INV-001', { type: 'reply', text: 'yes' })).toBe('CONFIRMED');
    expect(inv('INV-001').state.finalFee).toBe(12000);
    expect(sent().map((m) => m.kind)).toEqual(['offer', 'agree_pending', 'confirmed', 'summary']);
  });
  it('a stale timer (seq mismatch) does nothing', async () => {
    seed();
    await startRun('run1'); // seq 1
    label('unclear');
    await applyEvent('run1', 'INV-001', { type: 'reply', text: 'hmm' }); // seq 2
    sendEmail.mockClear();
    expect(await applyEvent('run1', 'INV-001', { type: 'timer', seq: 1 })).toBe('OPEN');
    expect(sent()).toEqual([]);
    expect(inv('INV-001').seq).toBe(2);
  });
  it('current timer sends one reminder quoting the offer, the next marks NO_RESPONSE', async () => {
    seed('run1', 1);
    await startRun('run1');
    await applyEvent('run1', 'INV-001', { type: 'timer', seq: 1 });
    expect(sent('reminder')[0].text).toContain('INR 10000');
    expect(scheduleInviteTimer).toHaveBeenLastCalledWith('run1', 'INV-001', 2, false);
    expect(await applyEvent('run1', 'INV-001', { type: 'timer', seq: 2 })).toBe('NO_RESPONSE');
  });
  it('a reply to a final invite does nothing and sends no email', async () => {
    seed();
    await startRun('run1');
    label('decline');
    await applyEvent('run1', 'INV-001', { type: 'reply', text: 'no thanks' });
    sendEmail.mockClear();
    classifyReply.mockClear();
    expect(await applyEvent('run1', 'INV-001', { type: 'reply', text: 'actually yes' })).toBe('DECLINED');
    expect(sent()).toEqual([]);
    expect(classifyReply).not.toHaveBeenCalled();
  });
  it('the second of two concurrent events retries and applies on fresh state', async () => {
    seed('run1', 1);
    await startRun('run1');
    classifyReply.mockImplementation(async (i) => {
      await tick();
      return i.text.includes('20') ? { intent: 'counter', fee: 20000, extraRequests: [] } : { intent: 'counter', fee: 18000, extraRequests: [] };
    });
    await Promise.all([
      applyEvent('run1', 'INV-001', { type: 'reply', text: 'I want 20k' }),
      applyEvent('run1', 'INV-001', { type: 'reply', text: 'ok 18k then' }),
    ]);
    // one counter at max, then a second over-max ask declines — never two counters
    expect(sent('counter_max')).toHaveLength(1);
    expect(sent('final_no')).toHaveLength(1);
    expect(inv('INV-001').state.status).toBe('DECLINED');
    expect(inv('INV-001').seq).toBe(3);
  });
  it('escalation emails the manager with ESCALATION [INV-xxx] and holds the creator', async () => {
    seed('run1', 1);
    await startRun('run1');
    label('accept', null, ['exclusivity']);
    expect(await applyEvent('run1', 'INV-001', { type: 'reply', text: 'yes but 3 months exclusivity' })).toBe('ESCALATED');
    const esc = sent('escalation')[0];
    expect(esc).toMatchObject({ to: 'manager@glowleaf.in', subject: 'ESCALATION [INV-001]' });
    expect(esc.text).toContain('yes but 3 months exclusivity');
    expect(sent('escalation_holding')[0].to).toBe('riya@creators.in');
  });
  it('opt-out sends nothing to the creator, ever again', async () => {
    seed();
    await startRun('run1');
    sendEmail.mockClear();
    label('opt_out');
    expect(await applyEvent('run1', 'INV-001', { type: 'reply', text: 'stop' })).toBe('DECLINED');
    await applyEvent('run1', 'INV-001', { type: 'timer', seq: 2 });
    await closeRun('run1');
    expect(sent().filter((m) => m.to === 'riya@creators.in')).toEqual([]);
  });
  it('logs the classifier label for every reply', async () => {
    seed('run1', 1);
    await startRun('run1');
    label('counter', 12000);
    await applyEvent('run1', 'INV-001', { type: 'reply', text: '12k?' });
    expect(store.messages.find((m) => m.kind === 'label')).toMatchObject({ direction: 'in', meta: { intent: 'counter', fee: 12000 } });
  });
  it('a failing timer schedule after a reply is logged, not thrown', async () => {
    seed('run1', 1);
    await startRun('run1');
    scheduleInviteTimer.mockRejectedValue(new Error('qstash down'));
    label('counter', 12000);
    expect(await applyEvent('run1', 'INV-001', { type: 'reply', text: '12k?' })).toBe('OPEN');
  });
});

describe('summary', () => {
  it('is sent once with exact lines in sheet order when the last invite closes', async () => {
    seed();
    await startRun('run1');
    label('accept', 12000);
    await applyEvent('run1', 'INV-001', { type: 'reply', text: 'yes at 12k' });
    expect(sent('summary')).toEqual([]);
    label('decline');
    await applyEvent('run1', 'INV-002', { type: 'reply', text: 'no' });
    const s = sent('summary');
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ to: 'manager@glowleaf.in', subject: 'Creator outreach summary' });
    expect(s[0].text.startsWith('INV-001 | CONFIRMED | 12000\nINV-002 | DECLINED | -')).toBe(true);
    expect(store.runs.get('run1')!.status).toBe('complete');
  });
  it('is sent once even when two invites finish at the same moment', async () => {
    seed();
    await startRun('run1');
    classifyReply.mockResolvedValue({ intent: 'decline', fee: null, extraRequests: [] });
    await Promise.all([
      applyEvent('run1', 'INV-001', { type: 'reply', text: 'no' }),
      applyEvent('run1', 'INV-002', { type: 'reply', text: 'no' }),
    ]);
    await finishRunIfDone('run1');
    expect(sent('summary')).toHaveLength(1);
  });
  it('closeRun marks all open invites NO_RESPONSE and sends the summary', async () => {
    seed();
    await startRun('run1');
    label('accept');
    await applyEvent('run1', 'INV-001', { type: 'reply', text: 'yes' });
    await closeRun('run1');
    expect(inv('INV-002').state.status).toBe('NO_RESPONSE');
    expect(sent('summary')[0].text.startsWith('INV-001 | CONFIRMED | 10000\nINV-002 | NO_RESPONSE | -')).toBe(true);
    await closeRun('run1');
    expect(sent('summary')).toHaveLength(1);
  });
  it('one summary per manager, each with only their invitations', async () => {
    seed();
    store.invites.get(key('run1', 'INV-002'))!.invitation.manager_email = 'other@glowleaf.in';
    await startRun('run1');
    await closeRun('run1');
    const s = sent('summary');
    expect(s.map((m) => [m.to, m.text.split('\n')[0]])).toEqual([
      ['manager@glowleaf.in', 'INV-001 | NO_RESPONSE | -'],
      ['other@glowleaf.in', 'INV-002 | NO_RESPONSE | -'],
    ]);
  });
});
