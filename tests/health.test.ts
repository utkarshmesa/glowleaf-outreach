import { afterEach, describe, expect, it, vi } from 'vitest';

// connection() needs a live Next request; outside Next it is a no-op for this test.
vi.mock('next/server', () => ({ connection: async () => {} }));

import { GET } from '@/app/api/health/route';

const KEYS = [
  'VERCEL_GIT_COMMIT_SHA',
  'DATABASE_URL',
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'INBOUND_DOMAIN',
  'RESEND_WEBHOOK_SECRET',
  'AI_MODEL',
  'GOOGLE_GENERATIVE_AI_API_KEY',
  'QSTASH_TOKEN',
  'QSTASH_CURRENT_SIGNING_KEY',
  'QSTASH_NEXT_SIGNING_KEY',
];

afterEach(() => vi.unstubAllEnvs());

function clearEnv() {
  for (const k of KEYS) vi.stubEnv(k, '');
}

describe('GET /api/health', () => {
  it('reports ok, local commit and all config false when nothing is set', async () => {
    clearEnv();
    const body = await (await GET()).json();
    expect(body).toEqual({
      ok: true,
      commit: 'local',
      config: { db: false, email: false, ai: false, timers: false },
    });
  });

  it('reports the deployed commit and each config group once all its keys are set', async () => {
    clearEnv();
    for (const k of KEYS) vi.stubEnv(k, 'x');
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abc123');
    const body = await (await GET()).json();
    expect(body.commit).toBe('abc123');
    expect(body.config).toEqual({ db: true, email: true, ai: true, timers: true });
  });

  it('keeps a group false when only some of its keys are set', async () => {
    clearEnv();
    vi.stubEnv('RESEND_API_KEY', 'x');
    const body = await (await GET()).json();
    expect(body.config.email).toBe(false);
    // inbound replies need the webhook secret too
    for (const k of ['RESEND_API_KEY', 'EMAIL_FROM', 'INBOUND_DOMAIN']) vi.stubEnv(k, 'x');
    expect((await (await GET()).json()).config.email).toBe(false);
  });

  it('ai: a direct Gemini id needs the Google key; a gateway id does not', async () => {
    clearEnv();
    vi.stubEnv('AI_MODEL', 'gemini-4-hydrogen');
    expect((await (await GET()).json()).config.ai).toBe(false);
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'k');
    expect((await (await GET()).json()).config.ai).toBe(true);
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', '');
    vi.stubEnv('GOOGLE_API_KEY', 'k');
    expect((await (await GET()).json()).config.ai).toBe(true);
    vi.stubEnv('GOOGLE_API_KEY', '');
    vi.stubEnv('AI_MODEL', 'google/gemini-4-hydrogen');
    expect((await (await GET()).json()).config.ai).toBe(true);
  });
});
