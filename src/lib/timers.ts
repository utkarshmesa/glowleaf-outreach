import { Client, Receiver } from '@upstash/qstash';

// A timer is a QStash delayed POST to /api/timer carrying the invite's seq at scheduling time.
// If seq has moved on when it fires, the handler does nothing.

export type TimerBody = { kind: 'timer'; runId: string; inviteId: string; seq: number } | { kind: 'deadline'; runId: string };

const client = () => new Client({ token: process.env.QSTASH_TOKEN!, baseUrl: process.env.QSTASH_URL || undefined });

/** QStash calls production (preview deployments are protected). APP_URL overrides for local dev. */
const timerUrl = () => {
  const base = process.env.APP_URL || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return `${base.replace(/\/+$/, '')}/api/timer`;
};

const minutes = (fast: boolean, envKey: string, fastVal: number, def: number) => {
  if (fast) return fastVal;
  const n = Number(process.env[envKey]);
  return process.env[envKey] && Number.isFinite(n) && n > 0 ? n : def;
};

async function publish(body: TimerBody, delaySeconds: number) {
  // delay is in seconds (verified against @upstash/qstash 2.13 types)
  await client().publishJSON({ url: timerUrl(), body, delay: Math.round(delaySeconds) });
}

export const scheduleInviteTimer = (runId: string, inviteId: string, seq: number, fast: boolean) =>
  publish({ kind: 'timer', runId, inviteId, seq }, minutes(fast, 'REPLY_TIMEOUT_MIN', 2, 25) * 60);

export const scheduleDeadline = (runId: string, fast: boolean) =>
  publish({ kind: 'deadline', runId }, minutes(fast, 'RUN_DEADLINE_MIN', 8, 100) * 60);

function parseBody(raw: string): TimerBody | null {
  try {
    const b = JSON.parse(raw);
    if (b?.kind === 'deadline' && typeof b.runId === 'string') return { kind: 'deadline', runId: b.runId };
    if (b?.kind === 'timer' && typeof b.runId === 'string' && typeof b.inviteId === 'string' && Number.isInteger(b.seq))
      return { kind: 'timer', runId: b.runId, inviteId: b.inviteId, seq: b.seq };
  } catch {}
  return null;
}

/** Checks the QStash signature (bound to our /api/timer URL) and the body shape. Never throws. */
export async function verifyTimerRequest(req: Request): Promise<{ ok: true; body: TimerBody } | { ok: false }> {
  try {
    const raw = await req.text();
    const receiver = new Receiver({
      currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY!,
      nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY!,
    });
    const valid = await receiver
      .verify({ signature: req.headers.get('upstash-signature') ?? '', body: raw, url: timerUrl() })
      .catch(() => false);
    if (!valid) return { ok: false };
    const body = parseBody(raw);
    return body ? { ok: true, body } : { ok: false };
  } catch {
    return { ok: false };
  }
}
