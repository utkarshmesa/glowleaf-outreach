import { connection } from 'next/server';

// Cache Components is on, so `export const dynamic` is not allowed (Next 16).
// connection() makes this run per request, so env changes show without a rebuild.
export async function GET() {
  await connection();
  const has = (...k: string[]) => k.every((x) => !!process.env[x]);
  return Response.json({
    ok: true,
    commit: process.env.VERCEL_GIT_COMMIT_SHA || 'local',
    config: {
      db: has('DATABASE_URL'),
      email: has('RESEND_API_KEY', 'EMAIL_FROM', 'INBOUND_DOMAIN', 'RESEND_WEBHOOK_SECRET'),
      // "provider/model" goes through AI Gateway; a plain Gemini id needs the Google key.
      ai: has('AI_MODEL') && (process.env.AI_MODEL!.includes('/') || has('GOOGLE_GENERATIVE_AI_API_KEY') || has('GOOGLE_API_KEY')),
      timers: has('QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'),
    },
  });
}
