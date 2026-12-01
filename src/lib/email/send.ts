import { Resend } from 'resend';
import { logMessage } from '@/lib/db';

// Reserved test domains are never sent to, only logged (also protects the Resend daily quota, D5).
const UNDELIVERABLE = /@([^@]+\.)?(example\.(com|org|net)|test|example|invalid|localhost)$/i;
const ATTEMPTS = 3;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Created on first send: `new Resend()` throws when the key is missing, which must not crash a route at import.
let client: Resend | null = null;
const resend = () => (client ??= new Resend(process.env.RESEND_API_KEY));
export const __resetResendForTests = () => {
  client = null;
};

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  /** Designed version; email clients that can't show HTML fall back to `text`, which holds the exact strings. */
  html?: string;
  replyTo?: string;
  idempotencyKey: string;
  runId: string;
  inviteId?: string;
  kind: string;
};

/** Bounded retries; never throws. Every attempt's outcome is logged to the messages table. */
export async function sendEmail(m: OutgoingEmail): Promise<{ delivered: boolean }> {
  const live = process.env.EMAIL_MODE !== 'log' && !UNDELIVERABLE.test(m.to);
  let delivered = false;
  let error: string | undefined;
  if (live) {
    for (let attempt = 0; attempt < ATTEMPTS && !delivered; attempt++) {
      if (attempt) await wait(500 * attempt);
      try {
        const { error: e } = await resend().emails.send(
          { from: process.env.EMAIL_FROM!, to: m.to, subject: m.subject, text: m.text, ...(m.html ? { html: m.html } : {}), replyTo: m.replyTo },
          { idempotencyKey: m.idempotencyKey },
        );
        if (e) error = e.message;
        else delivered = true;
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
    }
    if (delivered) error = undefined;
  }
  try {
    await logMessage({
      runId: m.runId,
      inviteId: m.inviteId,
      direction: 'out',
      kind: m.kind,
      to: m.to,
      subject: m.subject,
      body: m.text,
      delivered,
      meta: error ? { error } : live ? undefined : { skipped: 'reserved domain or log mode' },
    });
  } catch (e) {
    console.error('sendEmail: could not log message', e);
  }
  return { delivered };
}
