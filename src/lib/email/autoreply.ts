// Guardrail: automatic mail must never count as a creator's reply. An out-of-office read as "unclear"
// would spend the one clarification, and a second would wrongly close the invitation as DECLINED.

const SENDERS = /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|bounces?)@/i;
const SUBJECTS =
  /^(automatic reply|auto(matic)?[- ]?reply|auto:|out of (the )?office|ooo\b|delivery status notification|undeliver(able|ed)|mail delivery (failed|subsystem)|returned mail|failure notice)/i;

/** Returns why this message is automatic, or null when it looks like a person's reply. */
export function automaticReason(m: { from: string; subject?: string | null; headers?: Record<string, string> | null }): string | null {
  const h = Object.fromEntries(Object.entries(m.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v).toLowerCase()]));
  if (h['auto-submitted'] && h['auto-submitted'] !== 'no') return `Auto-Submitted: ${h['auto-submitted']}`;
  if (h['x-autoreply'] || h['x-autorespond'] || h['x-autoresponse']) return 'auto-responder header';
  if (/^(bulk|junk|list|auto_reply)$/.test(h['precedence'] ?? '')) return `Precedence: ${h['precedence']}`;
  if (h['x-failed-recipients']) return 'bounce';
  if (SENDERS.test(m.from)) return `sender ${m.from}`;
  const subject = (m.subject ?? '').replace(/^((re|fwd?|aw|sv)\s*:\s*)+/i, '').replace(/^\[[^\]]*\]\s*/, '').trim();
  if (SUBJECTS.test(subject)) return `subject "${m.subject}"`;
  return null;
}
