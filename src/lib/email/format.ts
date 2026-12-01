import type { Creator, Invitation, FinalStatus, ValidationError } from '@/lib/types';
import type { CreatorTemplate, ExtraRequest } from '@/lib/engine/negotiation';

// Every email the system sends is one of these fixed templates. The LLM never writes email text.

type Ctx = { invitation: Invitation; creator: Creator; fee?: number };
const STOP = '\n\nIf you would prefer not to hear from us again, just reply "stop".\n— Team Glowleaf';
const first = (n: string) => n.split(' ')[0] || n;

const T: Record<CreatorTemplate, (c: Ctx) => { s: string; b: string }> = {
  offer: ({ invitation: i, creator: c, fee }) => ({
    s: `Collaboration offer: ${i.campaign}`,
    b: `Hi ${first(c.name)},\n\nWe'd love to work with you on our ${i.campaign} campaign.\n\nDeliverables: ${i.deliverables}\nPosting deadline: ${i.post_deadline}\nFee: INR ${fee}\n\nCould you reply to let us know if this works for you?`,
  }),
  agree_pending: ({ invitation: i, fee }) => ({
    s: `Fee of INR ${fee} works for us`,
    b: `Thanks! We can do INR ${fee} for ${i.deliverables} (${i.campaign}, post by ${i.post_deadline}).\n\nPlease reply "yes" to confirm and we'll lock it in.`,
  }),
  counter_max: ({ invitation: i, fee }) => ({
    s: `Our best offer: INR ${fee}`,
    b: `Thanks for coming back to us. The best we can offer for ${i.campaign} is INR ${fee}. That is our final number.\n\nReply "yes" to confirm at INR ${fee}.`,
  }),
  final_no: ({ invitation: i }) => ({
    s: `Thank you`,
    b: `Thanks for considering ${i.campaign}. We can't go above our last offer, so we'll have to pass this time. We hope to work together soon.`,
  }),
  confirmed: ({ invitation: i, fee }) => ({
    s: `Confirmed: ${i.campaign} at INR ${fee}`,
    b: `You're confirmed for ${i.campaign} at INR ${fee}.\n\nDeliverables: ${i.deliverables}\nPosting deadline: ${i.post_deadline}\n\nOur brand manager will follow up with the product and brief.`,
  }),
  decline_ack: ({ invitation: i }) => ({
    s: `Thanks for letting us know`,
    b: `No problem at all. Thanks for considering ${i.campaign}. We'll keep you in mind for future campaigns.`,
  }),
  clarify: ({ invitation: i, fee }) => ({
    s: `Quick clarification`,
    b: `Thanks for your reply! Just to be sure: are you happy to do ${i.deliverables} for ${i.campaign} at INR ${fee}? If you'd like a different fee, please reply with the amount.`,
  }),
  reminder: ({ invitation: i, fee }) => ({
    s: `Reminder: Collaboration offer`,
    b: `Just following up on our offer of INR ${fee} for ${i.campaign} (${i.deliverables}, post by ${i.post_deadline}). Please reply to let us know either way.`,
  }),
  escalation_holding: () => ({
    s: `Checking with our team`,
    b: `Thanks for the details. I need to check one point with our brand manager and will get back to you.`,
  }),
  unclear_close: ({ invitation: i }) => ({
    s: `Closing the loop`,
    b: `We weren't able to confirm your participation in ${i.campaign}, so we'll treat this as a pass for now. Thanks for your time.`,
  }),
};

export function creatorEmail(t: CreatorTemplate, ctx: Ctx) {
  const { s, b } = T[t](ctx);
  return { subject: `[${ctx.invitation.invite_id}] ${s}`, text: b + STOP };
}

export function escalationSubject(inviteId: string) {
  return process.env.ESCALATION_SUBJECT_STYLE === 'prefixed' ? `[${inviteId}] ESCALATION [${inviteId}]` : `ESCALATION [${inviteId}]`;
}

const REASON: Record<ExtraRequest, string> = { exclusivity: 'exclusivity', usage_rights: 'rights to reuse their content in ads' };

export function escalationEmail(i: Invitation, c: Creator, reasons: ExtraRequest[], creatorText: string) {
  return {
    subject: escalationSubject(i.invite_id),
    text: `${c.name} (${c.creator_id}, ${c.email}) asked for ${reasons.map((r) => REASON[r]).join(' and ')}, which the ${i.campaign} brief doesn't cover.\n\nNothing has been agreed or refused. This needs your decision.\n\nTheir message:\n"${creatorText}"`,
  };
}

export type SummaryRow = { inviteId: string; status: FinalStatus; fee: number | null };

export function summaryLines(rows: SummaryRow[]) {
  return rows.map((r) => `${r.inviteId} | ${r.status} | ${r.status === 'CONFIRMED' && r.fee != null ? r.fee : '-'}`).join('\n');
}

export function summaryEmail(rows: SummaryRow[]) {
  return { subject: 'Creator outreach summary' as const, text: `${summaryLines(rows)}\n\n— Glowleaf outreach system` };
}

export function rejectionEmail(errors: ValidationError[]) {
  return {
    subject: 'Creator roster rejected: nothing was sent',
    text: `Your creator roster could not be processed, and no emails were sent to creators.\n\nPlease fix the following and upload again:\n\n${errors.map((e) => `- ${e.message}`).join('\n')}`,
  };
}

export function extractInviteId(subject: string): string | null {
  return subject.match(/\[([A-Za-z]+-?\d+[^\]]*)\]/)?.[1]?.trim() ?? null;
}
