import { Resend } from 'resend';
import { findByReplyToken, findBySubject, logMessage } from '@/lib/db';
import { applyEvent } from '@/lib/apply';
import { extractInviteId } from '@/lib/email/format';
import { stripQuoted } from '@/lib/email/quote';
import { automaticReason } from '@/lib/email/autoreply';

export const maxDuration = 120;

// Created per request: `new Resend()` throws without a key, which must not break the module at import.
const resend = () => new Resend(process.env.RESEND_API_KEY);
const addr = (s: string) => (s.match(/<([^>]+)>/)?.[1] ?? s).trim().toLowerCase();
const htmlToText = (h: string) =>
  h.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ');

/** Resend "email.received" webhook. Always 2xx once the signature is valid, so a bad email never causes retry storms. */
export async function POST(req: Request) {
  const payload = await req.text();
  let event: { type: string; data?: { email_id?: string } };
  try {
    const secret = process.env.RESEND_WEBHOOK_SECRET;
    if (!secret) throw new Error('RESEND_WEBHOOK_SECRET is not set');
    event = resend().webhooks.verify({
      payload,
      headers: { id: req.headers.get('svix-id') ?? '', timestamp: req.headers.get('svix-timestamp') ?? '', signature: req.headers.get('svix-signature') ?? '' },
      webhookSecret: secret,
    }) as typeof event;
  } catch {
    return new Response('bad signature', { status: 401 });
  }
  if (event.type !== 'email.received' || !event.data?.email_id) return Response.json({ ok: true });
  const emailId = event.data.email_id;

  try {
    // The webhook carries metadata only; fetch the body.
    const { data: email } = await resend().emails.receiving.get(emailId);
    if (!email) return Response.json({ ok: true });
    const from = addr(email.from);
    const recipients = [...(email.to ?? []), ...(email.received_for ?? [])].map(addr);
    const token = recipients.map((t) => t.match(/^r-([a-z0-9]+)@/)?.[1]).find(Boolean);
    const subjectId = extractInviteId(email.subject ?? '');
    const target = (token && (await findByReplyToken(token))) || (subjectId && (await findBySubject(subjectId, from))) || null;
    const text = stripQuoted(email.text ?? htmlToText(email.html ?? ''));
    // Guardrail: out-of-office replies and bounces are logged but never count as the creator's answer.
    const automatic = automaticReason({ from, subject: email.subject, headers: email.headers });

    const fresh = await logMessage({
      runId: target ? target.runId : 'unmatched',
      inviteId: target?.inviteId,
      direction: 'in',
      kind: automatic ? 'auto_reply' : 'reply',
      from,
      subject: email.subject,
      body: text,
      meta: automatic ? { ignored: automatic } : undefined,
      externalId: emailId,
    });
    if (!fresh || !target || automatic) return Response.json({ ok: true }); // duplicate, not ours, or automatic
    await applyEvent(target.runId, target.inviteId, { type: 'reply', text });
  } catch (e) {
    console.error('inbound failed', e); // logged above where possible; don't trigger webhook retries
  }
  return Response.json({ ok: true });
}
