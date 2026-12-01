import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const send = vi.fn();
const logMessage = vi.fn();
vi.mock('resend', () => ({
  Resend: class {
    constructor(key?: string) {
      if (!key) throw new Error('Missing API key');
    }
    emails = { send: (...a: unknown[]) => send(...a) };
  },
}));
vi.mock('@/lib/db', () => ({ logMessage: (...a: unknown[]) => logMessage(...a) }));

import { sendEmail, __resetResendForTests } from '@/lib/email/send';

const msg = (to = 'riya@creators.in') => ({
  to,
  subject: '[INV-001] Collaboration offer: Glow Serum Launch',
  text: 'Hi',
  replyTo: 'r-abc@mail.glowleaf.in',
  idempotencyKey: 'run1:INV-001:0:offer',
  runId: 'run1',
  inviteId: 'INV-001',
  kind: 'offer',
});

beforeEach(() => {
  send.mockReset();
  logMessage.mockReset().mockResolvedValue(true);
  __resetResendForTests();
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('EMAIL_FROM', 'Glowleaf <outreach@mail.glowleaf.in>');
  vi.stubEnv('EMAIL_MODE', '');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('sendEmail', () => {
  it('sends once with the idempotency key and logs it as delivered', async () => {
    send.mockResolvedValue({ data: { id: 'e1' }, error: null });
    expect(await sendEmail(msg())).toEqual({ delivered: true });
    expect(send).toHaveBeenCalledTimes(1);
    const [payload, opts] = send.mock.calls[0];
    expect(payload).toMatchObject({ from: 'Glowleaf <outreach@mail.glowleaf.in>', to: 'riya@creators.in', replyTo: 'r-abc@mail.glowleaf.in', subject: msg().subject });
    expect(opts).toEqual({ idempotencyKey: 'run1:INV-001:0:offer' });
    expect(logMessage).toHaveBeenCalledWith(expect.objectContaining({ direction: 'out', kind: 'offer', delivered: true, inviteId: 'INV-001' }));
  });
  it('sends the html version alongside the exact text when given', async () => {
    send.mockResolvedValue({ data: { id: 'e1' }, error: null });
    await sendEmail({ ...msg(), html: '<p>Hi</p>' });
    expect(send.mock.calls[0][0]).toMatchObject({ text: 'Hi', html: '<p>Hi</p>' });
  });
  it('retries at most 3 times, then reports not delivered without throwing', async () => {
    send.mockResolvedValue({ data: null, error: { message: 'rate limited' } });
    expect(await sendEmail(msg())).toEqual({ delivered: false });
    expect(send).toHaveBeenCalledTimes(3);
    expect(logMessage).toHaveBeenCalledWith(expect.objectContaining({ delivered: false, meta: { error: 'rate limited' } }));
  });
  it('recovers when a retry succeeds', async () => {
    send.mockRejectedValueOnce(new Error('socket hang up')).mockResolvedValue({ data: { id: 'e1' }, error: null });
    expect(await sendEmail(msg())).toEqual({ delivered: true });
    expect(send).toHaveBeenCalledTimes(2);
  });
  it.each(['riya.kapoor@example.com', 'x@sub.example.org', 'a@b.test', 'a@localhost', 'a@foo.invalid'])('never sends to reserved domain %s, only logs', async (to) => {
    expect(await sendEmail(msg(to))).toEqual({ delivered: false });
    expect(send).not.toHaveBeenCalled();
    expect(logMessage).toHaveBeenCalledWith(expect.objectContaining({ to, delivered: false, meta: { skipped: 'reserved domain or log mode' } }));
  });
  it('EMAIL_MODE=log sends nothing', async () => {
    vi.stubEnv('EMAIL_MODE', 'log');
    expect(await sendEmail(msg())).toEqual({ delivered: false });
    expect(send).not.toHaveBeenCalled();
  });
  it('missing RESEND_API_KEY → not delivered, no throw', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    expect(await sendEmail(msg())).toEqual({ delivered: false });
    expect(logMessage).toHaveBeenCalledWith(expect.objectContaining({ delivered: false }));
  });
  it('a logging failure never throws', async () => {
    send.mockResolvedValue({ data: { id: 'e1' }, error: null });
    logMessage.mockRejectedValue(new Error('db down'));
    expect(await sendEmail(msg())).toEqual({ delivered: true });
  });
});
