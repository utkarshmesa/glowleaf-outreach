import { describe, it, expect } from 'vitest';
import {
  initialState,
  onReply,
  onTimeout,
  onDeadline,
  type Classification,
  type ExtraRequest,
  type Intent,
  type InviteState,
} from '@/lib/engine/negotiation';

const creator = { creator_id: 'C001', name: 'Riya', email: 'r@x.com', niche: 'Skincare', standard_fee: 10000, max_fee: 14000 };
const brief = 'Glow Serum Launch\n1 Reel and 2 Stories';
const cls = (p: Partial<Classification>): Classification => ({ intent: 'unclear', fee: null, extraRequests: [], ...p });
const start = () => initialState(creator).state;
const reply = (s: InviteState, p: Partial<Classification>) => onReply(s, cls(p), creator, brief);

// Small seeded PRNG (mulberry32) so a failing invariant run can be reproduced.
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('engine', () => {
  it('opens with an offer at standard fee', () => {
    expect(initialState(creator).actions).toEqual([{ kind: 'email_creator', template: 'offer', fee: 10000 }]);
  });
  it('plain yes confirms at current offer', () => {
    expect(reply(start(), { intent: 'accept' }).state).toMatchObject({ status: 'CONFIRMED', finalFee: 10000 });
  });
  it('ask within max → agreed pending → yes confirms', () => {
    const a = reply(start(), { intent: 'counter', fee: 12000 });
    expect(a.state).toMatchObject({ status: 'OPEN', currentOffer: 12000, pendingConfirm: true });
    expect(a.actions[0]).toMatchObject({ template: 'agree_pending', fee: 12000 });
    expect(reply(a.state, { intent: 'accept' }).state).toMatchObject({ status: 'CONFIRMED', finalFee: 12000 });
  });
  it('explicit yes at a fee within max confirms directly', () => {
    expect(reply(start(), { intent: 'accept', fee: 13500 }).state).toMatchObject({ status: 'CONFIRMED', finalFee: 13500 });
  });
  it('ask above max → one counter at max → second over-max ask declines', () => {
    const a = reply(start(), { intent: 'counter', fee: 20000 });
    expect(a.actions[0]).toMatchObject({ template: 'counter_max', fee: 14000 });
    const b = reply(a.state, { intent: 'counter', fee: 18000 });
    expect(b.state.status).toBe('DECLINED');
    expect(b.actions[0]).toMatchObject({ template: 'final_no' });
  });
  it('accepting after counter confirms at max', () => {
    const a = reply(start(), { intent: 'counter', fee: 20000 });
    expect(reply(a.state, { intent: 'accept' }).state).toMatchObject({ status: 'CONFIRMED', finalFee: 14000 });
  });
  it('"yes at 20000" is a counter, not a deal', () => {
    const a = reply(start(), { intent: 'accept', fee: 20000 });
    expect(a.state.status).toBe('OPEN');
    expect(a.actions[0]).toMatchObject({ template: 'counter_max', fee: 14000 });
  });
  it('exclusivity not in brief escalates, never confirms', () => {
    const a = reply(start(), { intent: 'accept', extraRequests: ['exclusivity'] });
    expect(a.state.status).toBe('ESCALATED');
    expect(a.actions).toEqual([
      { kind: 'email_creator', template: 'escalation_holding' },
      { kind: 'escalate_manager', reasons: ['exclusivity'] },
    ]);
  });
  it('usage rights mentioned in brief do not escalate', () => {
    expect(onReply(start(), cls({ intent: 'accept', extraRequests: ['usage_rights'] }), creator, 'Includes 30-day paid ads usage rights').state.status).toBe('CONFIRMED');
  });
  it('decline', () => {
    expect(reply(start(), { intent: 'decline' }).state.status).toBe('DECLINED');
  });
  it('opt-out declines and sends nothing', () => {
    const d = reply(start(), { intent: 'opt_out' });
    expect(d.state).toMatchObject({ status: 'DECLINED', optedOut: true });
    expect(d.actions).toEqual([]);
  });
  it('opt-out wins over an extra request', () => {
    const d = reply(start(), { intent: 'opt_out', extraRequests: ['exclusivity'] });
    expect(d.state.status).toBe('DECLINED');
    expect(d.actions).toEqual([]);
  });
  it('unclear → clarify quoting the offer on the table → second unclear is a no', () => {
    const countered = reply(start(), { intent: 'counter', fee: 20000 }).state; // offer now 14000
    const a = reply(countered, { intent: 'unclear' });
    expect(a.actions[0]).toEqual({ kind: 'email_creator', template: 'clarify', fee: 14000 });
    expect(reply(a.state, { intent: 'unclear' }).state.status).toBe('DECLINED');
  });
  it('counter with no number is unclear', () => {
    expect(reply(start(), { intent: 'counter', fee: null }).actions[0]).toMatchObject({ template: 'clarify' });
  });
  it('a zero, negative or non-numeric fee counts as no number', () => {
    for (const fee of [0, -500, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(reply(start(), { intent: 'counter', fee }).actions[0]).toMatchObject({ template: 'clarify', fee: 10000 });
      expect(reply(start(), { intent: 'accept', fee }).state).toMatchObject({ status: 'CONFIRMED', finalFee: 10000 });
    }
  });
  it('fractional fees are rounded to whole rupees before checking max', () => {
    expect(reply(start(), { intent: 'accept', fee: 12000.4 }).state.finalFee).toBe(12000);
    expect(reply(start(), { intent: 'accept', fee: 14000.6 }).actions[0]).toMatchObject({ template: 'counter_max', fee: 14000 });
  });
  it('silence → one reminder quoting the offer → NO_RESPONSE', () => {
    const a = onTimeout(start());
    expect(a.actions[0]).toEqual({ kind: 'email_creator', template: 'reminder', fee: 10000 });
    const b = onTimeout(a.state);
    expect(b.state.status).toBe('NO_RESPONSE');
    expect(b.actions).toEqual([]);
  });
  it('deadline closes open as NO_RESPONSE', () => {
    expect(onDeadline(start()).state.status).toBe('NO_RESPONSE');
  });
  it('final states ignore further input', () => {
    const done = reply(start(), { intent: 'decline' }).state;
    expect(reply(done, { intent: 'accept' })).toEqual({ state: done, actions: [] });
    expect(onTimeout(done)).toEqual({ state: done, actions: [] });
    expect(onDeadline(done)).toEqual({ state: done, actions: [] });
  });
  it('INVARIANT: no fee above max is ever sent or confirmed (2,000 runs)', () => {
    const rand = rng(20261201);
    const intents: Intent[] = ['accept', 'counter', 'decline', 'unclear', 'opt_out'];
    const extras: ExtraRequest[][] = [[], [], [], [], ['exclusivity'], ['usage_rights']];
    const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
    for (let run = 0; run < 2000; run++) {
      let s = start();
      for (let step = 0; step < 6 && s.status === 'OPEN'; step++) {
        const r = rand();
        const fee = rand() < 0.7 ? Math.floor(rand() * 40000) - 1000 : null;
        const d =
          r < 0.1 ? onTimeout(s)
          : r < 0.13 ? onDeadline(s)
          : reply(s, { intent: pick(intents), fee, extraRequests: pick(extras) });
        for (const a of d.actions) if ('fee' in a && a.fee != null) expect(a.fee).toBeLessThanOrEqual(14000);
        s = d.state;
        expect(s.currentOffer).toBeLessThanOrEqual(14000);
      }
      if (s.finalFee != null) {
        expect(s.status).toBe('CONFIRMED');
        expect(s.finalFee).toBeLessThanOrEqual(14000);
        expect(Number.isInteger(s.finalFee)).toBe(true);
      }
    }
  });
});
