'use client';

import { useId, useMemo, useState } from 'react';
import { initialState, onReply } from '@/lib/engine/negotiation';
import { creatorEmail } from '@/lib/email/format';

// The template's own example creator and invitation. The verdict below comes from the real engine and the
// real email templates, so it is exactly what the app would do and send for this ask.
const creator = { creator_id: 'C001', name: 'Riya Kapoor', email: 'riya.kapoor@example.com', niche: 'Skincare', standard_fee: 10000, max_fee: 14000 }; // taste-skill-ignore: the official template's example creator, never shown or emailed
const invitation = { invite_id: 'INV-001', creator_id: 'C001', campaign: 'Glow Serum Launch', deliverables: '1 Reel and 2 Stories', post_deadline: '2026-12-15', manager_email: 'manager@example.com' }; // taste-skill-ignore: the official template's example invitation
const MIN = 8000;
const MAX = 20000;
const STEP = 500;
const inr = (n: number) => `INR ${n.toLocaleString('en-IN')}`;
const pos = (n: number) => `${((n - MIN) / (MAX - MIN)) * 100}%`;

function decide(ask: number) {
  const brief = `${invitation.campaign}\n${invitation.deliverables}`;
  const first = onReply(initialState(creator).state, { intent: 'counter', fee: ask, extraRequests: [] }, creator, brief);
  const a = first.actions[0];
  if (a?.kind !== 'email_creator') return null;
  const subject = creatorEmail(a.template, { invitation, creator, fee: a.fee }).subject;
  if (a.template === 'agree_pending')
    return { over: false, first: `We agree at ${inr(a.fee!)} and ask Riya to confirm.`, then: 'Her "yes" makes it CONFIRMED at that fee.', subject };
  const second = onReply(first.state, { intent: 'counter', fee: ask, extraRequests: [] }, creator, brief);
  const finalNo = second.actions[0]?.kind === 'email_creator' ? second.actions[0].template : null;
  return {
    over: true,
    first: `We come back once with ${inr(a.fee!)}, our final number.`,
    then: finalNo === 'final_no' ? `If she still wants ${inr(ask)}: a polite no, and the invitation is DECLINED.` : '',
    subject,
  };
}

export function FeeRule() {
  const [ask, setAsk] = useState(15000);
  const id = useId();
  const v = useMemo(() => decide(ask), [ask]);
  const over = ask > creator.max_fee;

  // The serum is what we'd actually offer: the ask itself up to the max, never above the etched line.
  const offered = Math.min(ask, creator.max_fee);
  const level = (n: number) => `${((n - MIN) / (MAX - MIN)) * 100}%`;

  return (
    <div className="sim">
      <div className="vial" role="img" aria-label={`Serum at ${inr(offered)}; the approved maximum is ${inr(creator.max_fee)}${over ? `; Riya asked ${inr(ask)}` : ''}`}>
        <div className="vial-glass">
          <span className="vial-serum" style={{ height: level(offered) }}>
            <span className="meniscus" />
          </span>
          {over && <span className="vial-ask" style={{ bottom: level(ask) }} />}
          <span className="vial-line max" style={{ bottom: level(creator.max_fee) }}>
            <b>MAX</b> {inr(creator.max_fee)}
          </span>
          <span className="vial-line std" style={{ bottom: level(creator.standard_fee) }}>
            standard {inr(creator.standard_fee)}
          </span>
        </div>
        <span className="vial-cap" />
      </div>

      <div className="sim-read">
      <div className="sim-head">
        <p className="who">
          Riya Kapoor <span>standard {inr(creator.standard_fee)}, approved up to {inr(creator.max_fee)}</span>
        </p>
        <p className="ask" aria-live="polite">
          <small>asks</small>
          {inr(ask)}
        </p>
      </div>

      <div>
        <div className="rail">
          <span className="bed" />
          <span className="zone" style={{ left: pos(creator.standard_fee), width: `calc(${pos(creator.max_fee)} - ${pos(creator.standard_fee)})` }} />
          <span className="over" style={{ left: pos(creator.max_fee) }} />
          <span className="tick" style={{ left: pos(creator.standard_fee) }} />
          <span className="tick max" style={{ left: pos(creator.max_fee) }} />
          <span className={`marker${over ? ' is-over' : ''}`} style={{ left: pos(ask) }} />
          <label htmlFor={id} className="sr">
            The fee Riya asks for
          </label>
          <input
            id={id}
            type="range"
            min={MIN}
            max={MAX}
            step={STEP}
            value={ask}
            onChange={(e) => setAsk(Number(e.target.value))}
            aria-valuetext={`${inr(ask)}${over ? ', above the approved maximum' : ''}`}
          />
        </div>
        <div className="rail-labels" aria-hidden="true">
          <span style={{ left: pos(creator.standard_fee) }}>standard</span>
          <span className="l-max" style={{ left: pos(creator.max_fee) }}>
            max {inr(creator.max_fee)}
          </span>
        </div>
      </div>

      {v && (
        <div className="verdict verdict-swap" key={v.over ? 'over' : 'within'} aria-live="polite">
          <p className="first">{v.first}</p>
          {v.then && <p className="then">{v.then}</p>}
          <p className="email">
            Email sent: <b>{v.subject}</b>
          </p>
        </div>
      )}
      </div>
    </div>
  );
}
