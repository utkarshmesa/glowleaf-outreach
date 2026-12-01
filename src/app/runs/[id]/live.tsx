'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Inv = {
  invite_id: string;
  campaign: string;
  creator_id: string;
  creator_name: string;
  status: string;
  fee: number | null;
  offer_on_table: number;
  standard_fee: number;
  max_fee: number;
};
export type Msg = {
  invite_id: string | null;
  direction: 'in' | 'out';
  kind: string;
  to_addr: string | null;
  from_addr: string | null;
  subject: string | null;
  body: string | null;
  meta: Record<string, unknown> | null;
  delivered: boolean | null;
  created_at: string;
};
type View = { run_id: string; status: string; summary_text: string | null; invitations: Inv[]; messages: Msg[] };

// Status words match the summary exactly; "In talks" while open.
export const LABEL: Record<string, string> = {
  OPEN: 'In talks',
  CONFIRMED: 'CONFIRMED',
  DECLINED: 'DECLINED',
  NO_RESPONSE: 'NO_RESPONSE',
  ESCALATED: 'ESCALATED',
};
const ORDER = ['OPEN', 'CONFIRMED', 'DECLINED', 'NO_RESPONSE', 'ESCALATED'];
const POLL_MS = 4000;
const inr = (n: number) => `INR ${n.toLocaleString('en-IN')}`;
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
/** Offer between standard (0%) and max (100%). Never past the max end. */
const pct = (i: Inv) => Math.min(100, Math.max(0, ((i.offer_on_table - i.standard_fee) / Math.max(i.max_fee - i.standard_fee, 1)) * 100));
const summaryLines = (s: string) => s.split('\n\n')[0];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function Live({ runId }: { runId: string }) {
  const [v, setV] = useState<View | null>(null);
  const [missing, setMissing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const prev = useRef<Map<string, string>>(new Map());

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/runs/${runId}`, { cache: 'no-store' });
      if (r.status === 404) {
        setMissing(true);
        return 'stop';
      }
      if (r.ok) {
        const j: View = await r.json();
        // Rows whose status or offer changed since the last poll get a brief tint.
        const changed = new Set<string>();
        for (const i of j.invitations) {
          const key = `${i.status}:${i.offer_on_table}`;
          const before = prev.current.get(i.invite_id);
          if (before && before !== key) changed.add(i.invite_id);
          prev.current.set(i.invite_id, key);
        }
        setV(j);
        if (changed.size) {
          setFlash(changed);
          setTimeout(() => setFlash(new Set()), 80);
        }
        if (j.status === 'complete') return 'stop';
      }
    } catch {
      // a network blip: keep polling
    }
    return 'go';
  }, [runId]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if ((await load()) === 'stop' || stopped) return;
      timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [load]);

  if (missing) return <h1 className="titlerow">No run with this id.</h1>;
  if (!v) return <p className="note">Opening the run…</p>;

  const total = v.invitations.length;
  const open = v.invitations.filter((i) => i.status === 'OPEN').length;
  const counts = Object.fromEntries(ORDER.map((s) => [s, v.invitations.filter((i) => i.status === s).length]));
  const campaigns = [...new Set(v.invitations.map((i) => i.campaign).filter(Boolean))];
  const runErrors = v.messages.filter((m) => m.kind === 'error' && !m.invite_id);
  const done = v.status === 'complete';

  return (
    <>
      <div className="titlerow">
        <div>
          <h1>{campaigns.length === 1 ? campaigns[0] : 'Creator outreach'}</h1>
          <p className={`finding${done ? ' done' : ''}`} aria-live="polite">
            <span className="live" aria-hidden="true" />
            {done
              ? `All ${plural(total, 'invitation', 'invitations')} settled. The summary has been sent.`
              : `${open} of ${plural(total, 'invitation', 'invitations')} still in talks. The summary goes out when the last one settles.`}
          </p>
        </div>
        <span className="runid">Run {v.run_id}</span>
      </div>

      <dl className="tally" aria-label="Invitations by status">
        {ORDER.map((s) => (
          <div key={s}>
            <dt>{LABEL[s]}</dt>
            <dd className={counts[s] === 0 ? 'zero' : ''}>{counts[s]}</dd>
          </div>
        ))}
      </dl>

      <section className="panel" aria-labelledby="ledger-h">
        <div className="panel-head">
          <h2 id="ledger-h">Invitations</h2>
          <p>Each track runs from the standard fee to the approved maximum. The marker is the offer on the table.</p>
        </div>
        <table className="ledger">
          <thead>
            <tr>
              <th scope="col">Invite</th>
              <th scope="col">Creator</th>
              <th scope="col">Offer</th>
              <th scope="col">Status</th>
              <th scope="col" className="num">
                Final fee
              </th>
            </tr>
          </thead>
          <tbody>
            {v.invitations.map((i) => (
              <tr key={i.invite_id} className={flash.has(i.invite_id) ? 'changed' : ''}>
                <td className="inv" data-label="Invite">
                  {i.invite_id}
                </td>
                <td data-label="Creator">{i.creator_name}</td>
                <td className="wide" data-label="Offer">
                  <div className="offer">
                    <div
                      className={`track${i.status === 'CONFIRMED' ? ' done' : ''}`}
                      role="img"
                      aria-label={`Offer ${inr(i.offer_on_table)}, standard ${inr(i.standard_fee)}, max ${inr(i.max_fee)}`}
                    >
                      <span className="fill" style={{ width: `${pct(i)}%` }} />
                      <span className="cap" />
                      <span className="marker" style={{ left: `${pct(i)}%` }} />
                    </div>
                    <small>
                      <b>{inr(i.offer_on_table)}</b> on the table, max {inr(i.max_fee)}
                    </small>
                  </div>
                </td>
                <td data-label="Status">
                  <span className={`pill s-${i.status}`} aria-live="polite">
                    {LABEL[i.status] ?? i.status}
                  </span>
                </td>
                <td className="num" data-label="Final fee">
                  <span className={`finalfee${i.status === 'CONFIRMED' && i.fee != null ? '' : ' none'}`}>
                    {i.status === 'CONFIRMED' && i.fee != null ? i.fee : '-'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {v.summary_text && (
        <section className="sent" aria-labelledby="sent-h">
          <div>
            <h2 id="sent-h">Creator outreach summary</h2>
            <p>Sent to the brand manager, exactly as below.</p>
          </div>
          <button
            type="button"
            className="btn small"
            onClick={() =>
              navigator.clipboard
                .writeText(summaryLines(v.summary_text!))
                .then(() => setCopied(true))
                .catch(() => {})
            }
          >
            {copied ? 'Copied' : 'Copy summary'}
          </button>
          <pre>{summaryLines(v.summary_text)}</pre>
        </section>
      )}

      <section className="panel threads" aria-labelledby="threads-h">
        <div className="panel-head">
          <h2 id="threads-h">Email threads</h2>
          <p>Every email sent and received, and how each reply was read.</p>
        </div>
        {v.invitations.map((i) => (
          <Thread key={i.invite_id} runId={runId} inv={i} messages={v.messages.filter((m) => m.invite_id === i.invite_id)} onSent={load} />
        ))}
        {runErrors.length > 0 && (
          <details>
            <summary>Run problems ({runErrors.length})</summary>
            <div className="thread">
              {runErrors.map((m, k) => (
                <MessageView key={k} m={m} />
              ))}
            </div>
          </details>
        )}
      </section>
    </>
  );
}

function Thread({ runId, inv, messages, onSent }: { runId: string; inv: Inv; messages: Msg[]; onSent: () => Promise<unknown> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await fetch(`/api/runs/${runId}/reply`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ invite_id: inv.invite_id, text }),
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.ok) {
        setText('');
        setNote(`Applied. Status: ${LABEL[j.status] ?? j.status}.`);
      } else setNote(j?.errors?.[0]?.message ?? `Failed (HTTP ${r.status}).`);
      await onSent();
    } catch {
      setNote('Could not reach the server.');
    }
    setBusy(false);
  }

  return (
    <details>
      <summary>
        <strong>{inv.invite_id}</strong> {inv.creator_name}
        <span className="count">{plural(messages.length, 'entry', 'entries')}</span>
      </summary>
      <div className="thread">
        {messages.map((m, k) => (
          <MessageView key={k} m={m} />
        ))}
        {inv.status === 'OPEN' && (
          <form className="simulate" onSubmit={send}>
            <label htmlFor={`reply-${inv.invite_id}`}>Send a test reply as {inv.creator_name}</label>
            <textarea id={`reply-${inv.invite_id}`} value={text} onChange={(e) => setText(e.target.value)} placeholder="Can you do 12,000?" />
            <div className="row">
              <button type="submit" className="btn small secondary" disabled={busy || !text.trim()}>
                {busy ? 'Sending…' : 'Send test reply'}
              </button>
              {note && (
                <span className="note" role="status">
                  {note}
                </span>
              )}
            </div>
          </form>
        )}
      </div>
    </details>
  );
}

export function MessageView({ m }: { m: Msg }) {
  if (m.kind === 'label') {
    const c = m.meta as { intent?: string; fee?: number | null; extraRequests?: string[] } | null;
    const fee = c?.fee != null ? `, fee ${inr(c.fee)}` : '';
    const extra = c?.extraRequests?.length ? `, asks for ${c.extraRequests.join(' and ').replace('_', ' ')}` : '';
    return (
      <p className="msg label">
        Read as {c?.intent ?? 'unknown'}
        {fee}
        {extra}
      </p>
    );
  }
  if (m.kind === 'auto_reply') {
    const why = (m.meta as { ignored?: string } | null)?.ignored;
    return (
      <article className="msg in auto">
        <header>
          <strong>{m.subject ?? 'Automatic reply'}</strong>
          <small>
            from {m.from_addr ?? 'creator'}, {time(m.created_at)}, automatic reply, not counted{why ? ` (${why})` : ''}
          </small>
        </header>
      </article>
    );
  }
  if (m.kind === 'error') {
    const meta = m.meta as { where?: string; error?: string } | null;
    return (
      <article className="msg error">
        <header>
          <strong>Problem: {meta?.where ?? 'unknown step'}</strong>
          <small>{time(m.created_at)}</small>
        </header>
        <span>{meta?.error}</span>
      </article>
    );
  }
  const skipped = (m.meta as { skipped?: string } | null)?.skipped;
  const failed = (m.meta as { error?: string } | null)?.error;
  const state = m.direction === 'in' ? '' : m.delivered ? 'sent' : skipped ? 'logged only (test address)' : failed ? `not sent: ${failed}` : '';
  return (
    <article className={`msg ${m.direction}`}>
      <header>
        <strong>{m.subject ?? (m.direction === 'in' ? 'Reply' : m.kind)}</strong>
        <small>
          {m.direction === 'in' ? `from ${m.from_addr ?? 'creator'}` : `to ${m.to_addr}`}, {time(m.created_at)}
          {state && `, ${state}`}
        </small>
      </header>
      {m.body && <pre>{m.body}</pre>}
    </article>
  );
}
