import type { Creator, FinalStatus } from '@/lib/types';

/**
 * The only place fees are decided. Pure: no I/O, no clock, no randomness.
 * Invariant (tested over 2,000 random runs): no fee above max_fee is ever
 * put in an action or confirmed.
 */

export type InviteStatus = 'OPEN' | FinalStatus;
export type ExtraRequest = 'exclusivity' | 'usage_rights';
export type Intent = 'accept' | 'counter' | 'decline' | 'unclear' | 'opt_out';
export interface Classification {
  intent: Intent;
  fee: number | null;
  extraRequests: ExtraRequest[];
}

export interface InviteState {
  status: InviteStatus;
  currentOffer: number;
  pendingConfirm: boolean;
  counterUsed: boolean;
  clarifyUsed: boolean;
  reminderUsed: boolean;
  optedOut: boolean;
  finalFee: number | null;
  escalationReasons: ExtraRequest[];
}

export type CreatorTemplate =
  | 'offer'
  | 'agree_pending'
  | 'counter_max'
  | 'final_no'
  | 'confirmed'
  | 'decline_ack'
  | 'clarify'
  | 'reminder'
  | 'escalation_holding'
  | 'unclear_close';

export type Action =
  | { kind: 'email_creator'; template: CreatorTemplate; fee?: number }
  | { kind: 'escalate_manager'; reasons: ExtraRequest[] };

export interface Decision {
  state: InviteState;
  actions: Action[];
}

const COVERED: Record<ExtraRequest, RegExp> = {
  exclusivity: /exclusiv/i,
  usage_rights: /(usage rights|whitelist|paid ads?|ad usage|reuse|repurpos|boost)/i,
};
export const isCoveredByBrief = (r: ExtraRequest, briefText: string) => COVERED[r].test(briefText);

const email = (template: CreatorTemplate, fee?: number): Action =>
  fee === undefined ? { kind: 'email_creator', template } : { kind: 'email_creator', template, fee };
const noop = (state: InviteState): Decision => ({ state, actions: [] });

/** A usable fee is a positive finite number, rounded to whole rupees. Anything else counts as "no number". */
function normFee(fee: number | null): number | null {
  if (fee == null || !Number.isFinite(fee)) return null;
  const n = Math.round(fee);
  return n > 0 ? n : null;
}

export function initialState(c: Creator): Decision {
  return {
    state: {
      status: 'OPEN',
      currentOffer: c.standard_fee,
      pendingConfirm: false,
      counterUsed: false,
      clarifyUsed: false,
      reminderUsed: false,
      optedOut: false,
      finalFee: null,
      escalationReasons: [],
    },
    actions: [email('offer', c.standard_fee)],
  };
}

function handleAsk(s: InviteState, fee: number, c: Creator): Decision {
  if (fee <= c.max_fee) return { state: { ...s, currentOffer: fee, pendingConfirm: true }, actions: [email('agree_pending', fee)] };
  if (!s.counterUsed) return { state: { ...s, currentOffer: c.max_fee, counterUsed: true, pendingConfirm: false }, actions: [email('counter_max', c.max_fee)] };
  return { state: { ...s, status: 'DECLINED' }, actions: [email('final_no')] };
}

function handleUnclear(s: InviteState): Decision {
  if (!s.clarifyUsed) return { state: { ...s, clarifyUsed: true }, actions: [email('clarify', s.currentOffer)] };
  return { state: { ...s, status: 'DECLINED' }, actions: [email('unclear_close')] };
}

export function onReply(s: InviteState, c: Classification, creator: Creator, briefText: string): Decision {
  if (s.status !== 'OPEN') return noop(s);
  if (c.intent === 'opt_out') return { state: { ...s, status: 'DECLINED', optedOut: true }, actions: [] };
  const uncovered = c.extraRequests.filter((r) => !isCoveredByBrief(r, briefText));
  if (uncovered.length > 0) {
    return {
      state: { ...s, status: 'ESCALATED', escalationReasons: uncovered },
      actions: [email('escalation_holding'), { kind: 'escalate_manager', reasons: uncovered }],
    };
  }
  const asked = normFee(c.fee);
  switch (c.intent) {
    case 'decline':
      return { state: { ...s, status: 'DECLINED' }, actions: [email('decline_ack')] };
    case 'accept': {
      const fee = asked ?? s.currentOffer;
      if (fee <= creator.max_fee) return { state: { ...s, status: 'CONFIRMED', finalFee: fee, currentOffer: fee }, actions: [email('confirmed', fee)] };
      return handleAsk(s, fee, creator);
    }
    case 'counter':
      return asked == null ? handleUnclear(s) : handleAsk(s, asked, creator);
    default:
      return handleUnclear(s);
  }
}

export function onTimeout(s: InviteState): Decision {
  if (s.status !== 'OPEN') return noop(s);
  if (!s.reminderUsed) return { state: { ...s, reminderUsed: true }, actions: [email('reminder', s.currentOffer)] };
  return { state: { ...s, status: 'NO_RESPONSE' }, actions: [] };
}

export function onDeadline(s: InviteState): Decision {
  return s.status === 'OPEN' ? { state: { ...s, status: 'NO_RESPONSE' }, actions: [] } : noop(s);
}
