import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const publishJSON = vi.fn();
const verify = vi.fn();
const clientCfg = vi.fn();
const receiverCfg = vi.fn();
vi.mock('@upstash/qstash', () => ({
  Client: class {
    constructor(cfg: unknown) {
      clientCfg(cfg);
    }
    publishJSON = (...a: unknown[]) => publishJSON(...a);
  },
  Receiver: class {
    constructor(cfg: unknown) {
      receiverCfg(cfg);
    }
    verify = (...a: unknown[]) => verify(...a);
  },
}));

import { scheduleInviteTimer, scheduleDeadline, verifyTimerRequest } from '@/lib/timers';

beforeEach(() => {
  publishJSON.mockReset().mockResolvedValue({ messageId: 'm1' });
  verify.mockReset();
  clientCfg.mockReset();
  receiverCfg.mockReset();
  vi.stubEnv('QSTASH_TOKEN', 'tok');
  vi.stubEnv('QSTASH_URL', '');
  vi.stubEnv('QSTASH_CURRENT_SIGNING_KEY', 'cur');
  vi.stubEnv('QSTASH_NEXT_SIGNING_KEY', 'next');
  vi.stubEnv('APP_URL', '');
  vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'glowleaf-outreach-seven.vercel.app');
  vi.stubEnv('REPLY_TIMEOUT_MIN', '');
  vi.stubEnv('RUN_DEADLINE_MIN', '');
});
afterEach(() => vi.unstubAllEnvs());

const req = (body: string, sig = 'sig') => new Request('https://whatever/api/timer', { method: 'POST', body, headers: { 'upstash-signature': sig } });

describe('timers', () => {
  it('invite timer: 25 min by default, to the production /api/timer, carrying seq', async () => {
    await scheduleInviteTimer('run1', 'INV-001', 3, false);
    expect(publishJSON).toHaveBeenCalledWith({
      url: 'https://glowleaf-outreach-seven.vercel.app/api/timer',
      body: { kind: 'timer', runId: 'run1', inviteId: 'INV-001', seq: 3 },
      delay: 1500,
    });
    expect(clientCfg).toHaveBeenCalledWith({ token: 'tok', baseUrl: undefined });
  });
  it('fast mode uses 2 min timers and an 8 min deadline', async () => {
    await scheduleInviteTimer('run1', 'INV-001', 0, true);
    await scheduleDeadline('run1', true);
    expect(publishJSON.mock.calls.map((c) => c[0].delay)).toEqual([120, 480]);
  });
  it('deadline is 100 min by default and env can override both delays', async () => {
    await scheduleDeadline('run1', false);
    expect(publishJSON.mock.calls[0][0]).toMatchObject({ body: { kind: 'deadline', runId: 'run1' }, delay: 6000 });
    vi.stubEnv('REPLY_TIMEOUT_MIN', '10');
    vi.stubEnv('RUN_DEADLINE_MIN', '90');
    await scheduleInviteTimer('run1', 'INV-001', 0, false);
    await scheduleDeadline('run1', false);
    expect(publishJSON.mock.calls.slice(1).map((c) => c[0].delay)).toEqual([600, 5400]);
  });
  it('APP_URL overrides the target (local dev) and QSTASH_URL points the client at a dev server', async () => {
    vi.stubEnv('APP_URL', 'http://localhost:3000/');
    vi.stubEnv('QSTASH_URL', 'http://127.0.0.1:8080');
    await scheduleInviteTimer('run1', 'INV-001', 0, false);
    expect(publishJSON.mock.calls[0][0].url).toBe('http://localhost:3000/api/timer');
    expect(clientCfg).toHaveBeenCalledWith({ token: 'tok', baseUrl: 'http://127.0.0.1:8080' });
  });
  it('verify: valid signature returns the body and binds the check to our /api/timer url', async () => {
    verify.mockResolvedValue(true);
    const body = JSON.stringify({ kind: 'timer', runId: 'run1', inviteId: 'INV-001', seq: 2 });
    expect(await verifyTimerRequest(req(body))).toEqual({ ok: true, body: JSON.parse(body) });
    expect(verify).toHaveBeenCalledWith({ signature: 'sig', body, url: 'https://glowleaf-outreach-seven.vercel.app/api/timer' });
    expect(receiverCfg).toHaveBeenCalledWith({ currentSigningKey: 'cur', nextSigningKey: 'next' });
  });
  it('verify: bad or missing signature is rejected', async () => {
    verify.mockRejectedValue(new Error('invalid signature'));
    expect(await verifyTimerRequest(req('{}'))).toEqual({ ok: false });
    verify.mockResolvedValue(false);
    expect(await verifyTimerRequest(req('{}', ''))).toEqual({ ok: false });
  });
  it('verify: a signed but malformed body is rejected, not thrown', async () => {
    verify.mockResolvedValue(true);
    expect(await verifyTimerRequest(req('not json'))).toEqual({ ok: false });
    expect(await verifyTimerRequest(req(JSON.stringify({ kind: 'timer', runId: 'r' })))).toEqual({ ok: false });
  });
});
