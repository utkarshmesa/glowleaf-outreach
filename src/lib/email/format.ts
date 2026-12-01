import type { Creator, Invitation, FinalStatus, ValidationError } from '@/lib/types';
import type { CreatorTemplate, ExtraRequest } from '@/lib/engine/negotiation';
import { creatorHtml, escalationHtml, inrNice, rejectionHtml, summaryHtml } from '@/lib/email/html';

// Every email the system sends is one of these fixed templates. The LLM never writes email text.

type Ctx = { invitation: Invitation; creator: Creator; fee?: number };
// Written as a brand partnerships team writes to creators: a greeting by first name, the specifics,
// one clear ask, a sign-off. Fees stay plain digits ("INR 10000") in the text: the summary checks
// and the over-max guard read them. The approved maximum is never shown to a creator.
const SIGN = '\n\nWarm regards,\nPartnerships team, Glowleaf';
const STOP = `\n\nIf you'd rather not hear from us about future campaigns, just reply "stop" and we won't email you again.`;
const first = (n: string) => n.split(' ')[0] || n;
const hi = (c: Creator) => `Hi ${first(c.name)},\n\n`;
const terms = (i: Invitation, fee?: number) => `Deliverables: ${i.deliverables}\nPosting deadline: ${i.post_deadline}\nFee: INR ${fee}`;

const T: Record<CreatorTemplate, (c: Ctx) => { s: string; b: string }> = {
  offer: ({ invitation: i, creator: c, fee }) => ({
    s: `Paid collaboration with Glowleaf: ${i.campaign}`,
    b:
      hi(c) +
      `I'm writing from the partnerships team at Glowleaf. We're putting together ${i.campaign} and would love to have you on it. ` +
      `Your ${c.niche ? `${c.niche.toLowerCase()} ` : ''}content is very much the voice we had in mind.\n\n` +
      `Here's what we're proposing:\n\n${terms(i, fee)}\n\n` +
      `If this works for you, a quick reply is all we need to get started. Happy to answer any questions in the meantime.` +
      SIGN,
  }),
  agree_pending: ({ invitation: i, creator: c, fee }) => ({
    s: `Fee of INR ${fee} works for us`,
    b:
      hi(c) +
      `Thanks for coming back to us. INR ${fee} works on our side for ${i.deliverables} on ${i.campaign}, posting by ${i.post_deadline}.\n\n` +
      `Could you reply with a quick "yes" to confirm? As soon as we have it, we'll lock this in and share the next steps.` +
      SIGN,
  }),
  counter_max: ({ invitation: i, creator: c, fee }) => ({
    s: `Our best offer: INR ${fee}`,
    b:
      hi(c) +
      `Thank you for being upfront about your rate. We've gone back to the budget for ${i.campaign}, and the best we can offer is INR ${fee} for ${i.deliverables}. That is our final number for this campaign.\n\n` +
      `If that works for you, reply "yes" and we'll confirm it straight away.` +
      SIGN,
  }),
  final_no: ({ invitation: i, creator: c }) => ({
    s: `Thank you for considering ${i.campaign}`,
    b:
      hi(c) +
      `Thank you for considering ${i.campaign}. We aren't able to go above the offer we shared, so we'll have to pass on this one. ` +
      `We'd very much like to work with you on a future campaign and will keep you in mind.` +
      SIGN,
  }),
  confirmed: ({ invitation: i, creator: c, fee }) => ({
    s: `Confirmed: ${i.campaign} at INR ${fee}`,
    b:
      hi(c) +
      `Wonderful, you're confirmed for ${i.campaign}. Here's what we agreed:\n\n${terms(i, fee)}\n\n` +
      `Our brand manager will be in touch shortly with the product and the full brief. Thank you, we're looking forward to it.` +
      SIGN,
  }),
  decline_ack: ({ invitation: i, creator: c }) => ({
    s: `Thanks for letting us know`,
    b: hi(c) + `No problem at all, and thank you for getting back to us about ${i.campaign}. We'll keep you in mind for future campaigns.` + SIGN,
  }),
  clarify: ({ invitation: i, creator: c, fee }) => ({
    s: `Quick clarification`,
    b:
      hi(c) +
      `Thanks for your reply. Just so we get this right: are you happy to do ${i.deliverables} for ${i.campaign} at INR ${fee}?\n\n` +
      `A simple "yes" works, or let us know the fee you have in mind.` +
      SIGN,
  }),
  reminder: ({ invitation: i, creator: c, fee }) => ({
    s: `Following up: ${i.campaign}`,
    b:
      hi(c) +
      `I wanted to follow up on our note about ${i.campaign}: ${i.deliverables}, posting by ${i.post_deadline}, for INR ${fee}.\n\n` +
      `Would you be up for it? A one-line reply either way is perfect.` +
      SIGN,
  }),
  escalation_holding: ({ creator: c }) => ({
    s: `Checking with our team`,
    b: hi(c) + `Thanks for the details. That's a point we need to check with our brand manager, who will get back to you directly.` + SIGN,
  }),
  unclear_close: ({ invitation: i, creator: c }) => ({
    s: `Closing the loop`,
    b:
      hi(c) +
      `We haven't been able to confirm your participation in ${i.campaign}, so we'll close this one for now. ` +
      `Thank you for your time, and we hope to work together on a future campaign.` +
      SIGN,
  }),
};

// Headline for the HTML version only; the subject and plain text are unchanged.
const HEADLINE: Record<CreatorTemplate, (c: Ctx) => string> = {
  offer: ({ invitation: i, fee }) => `${inrNice(fee ?? 0)} for ${i.deliverables}`,
  agree_pending: ({ fee }) => `${inrNice(fee ?? 0)} works for us`,
  counter_max: ({ fee }) => `Our best offer is ${inrNice(fee ?? 0)}`,
  final_no: () => `We'll pass this time`,
  confirmed: ({ fee }) => `You're confirmed at ${inrNice(fee ?? 0)}`,
  decline_ack: () => 'Thanks for letting us know',
  clarify: ({ fee }) => `Quick check: ${inrNice(fee ?? 0)}?`,
  reminder: ({ fee }) => `${inrNice(fee ?? 0)} is still on the table`,
  escalation_holding: () => 'Checking one point with our team',
  unclear_close: () => 'Closing the loop',
};
const ASKS_FOR_REPLY = new Set<CreatorTemplate>(['offer', 'agree_pending', 'counter_max', 'clarify', 'reminder']);

export function creatorEmail(t: CreatorTemplate, ctx: Ctx) {
  const { s, b } = T[t](ctx);
  const subject = `[${ctx.invitation.invite_id}] ${s}`;
  return {
    subject,
    text: b + STOP,
    html: creatorHtml({ inviteId: ctx.invitation.invite_id, campaign: ctx.invitation.campaign, headline: HEADLINE[t](ctx), preheader: s, body: b, replyHint: ASKS_FOR_REPLY.has(t) }),
  };
}

export function escalationSubject(inviteId: string) {
  return process.env.ESCALATION_SUBJECT_STYLE === 'prefixed' ? `[${inviteId}] ESCALATION [${inviteId}]` : `ESCALATION [${inviteId}]`;
}

const REASON: Record<ExtraRequest, string> = { exclusivity: 'exclusivity', usage_rights: 'rights to reuse their content in ads' };

export function escalationEmail(i: Invitation, c: Creator, reasons: ExtraRequest[], creatorText: string) {
  const asked = reasons.map((r) => REASON[r]).join(' and ');
  return {
    subject: escalationSubject(i.invite_id),
    text: `${c.name} (${c.creator_id}, ${c.email}) asked for ${asked}, which the ${i.campaign} brief doesn't cover.\n\nNothing has been agreed or refused. This needs your decision.\n\nTheir message:\n"${creatorText}"`,
    html: escalationHtml({ inviteId: i.invite_id, name: c.name, detail: `${c.creator_id}, ${c.email}, invitation ${i.invite_id}`, asked, campaign: i.campaign, quote: creatorText }),
  };
}

export type SummaryRow = { inviteId: string; status: FinalStatus; fee: number | null };

export function summaryLines(rows: SummaryRow[]) {
  return rows.map((r) => `${r.inviteId} | ${r.status} | ${r.status === 'CONFIRMED' && r.fee != null ? r.fee : '-'}`).join('\n');
}

export function summaryEmail(rows: SummaryRow[]) {
  const lines = summaryLines(rows);
  const confirmed = rows.filter((r) => r.status === 'CONFIRMED').length;
  const counts = `${rows.length} ${rows.length === 1 ? 'invitation' : 'invitations'}, ${confirmed} confirmed.`;
  return {
    subject: 'Creator outreach summary' as const,
    text: `${lines}\n\n— Glowleaf outreach system`,
    html: summaryHtml(lines.split('\n'), counts),
  };
}

export function rejectionEmail(errors: ValidationError[]) {
  return {
    subject: 'Creator roster rejected: nothing was sent',
    text: `Your creator roster could not be processed, and no emails were sent to creators.\n\nPlease fix the following and upload again:\n\n${errors.map((e) => `- ${e.message}`).join('\n')}`,
    html: rejectionHtml(errors.map((e) => e.message)),
  };
}

export function extractInviteId(subject: string): string | null {
  return subject.match(/\[([A-Za-z]+-?\d+[^\]]*)\]/)?.[1]?.trim() ?? null;
}
