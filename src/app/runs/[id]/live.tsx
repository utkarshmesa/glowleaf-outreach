'use client';

import { useCallback, useEffect, useState } from 'react';

type Inv = {
  invite_id: string;
  creator_id: string;
  creator_name: string;
  status: string;
  fee: number | null;
  offer_on_table: number;
  standard_fee: number;
  max_fee: number;
};
type Msg = {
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

const LABEL: Record<string, string> = {
  OPEN: 'In talks',
  CONFIRMED: 'CONFIRMED',
  DECLINED: 'DECLINED',
  NO_RESPONSE: 'NO_RESPONSE',
  ESCALATED: 'ESCALATED',
};
const POLL_MS = 4000;
const inr = (n: number) => `INR ${n.toLocaleString('en-IN')}`;
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
/** Position of the offer between standard (0%) and max (100%). Never past the max end. */
const pct = (i: Inv) => Math.min(100, Math.max(0, ((i.offer_on_table - i.standard_fee) / Math.max(i.max_fee - i.standard_fee, 1)) * 100));
const summaryLines = (s: string) => s.split('\n\n')[0];

export function Live({ runId }: { runId: string }) {
  const [v, setV] = useState<View | null>(null);
  const [missing, setMissing] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/runs/${runId}`, { cache: 'no-store' });
      if (r.status === 404) {
        setMissing(true);
        return 'stop';
      }
      if (r.ok) {
        const j: View = await r.json();
        setV(j);
        if (j.status === 'complete') return 'stop';
      }
    } catch {
      // network blip: keep polling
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

  if (missing) return <p>No run with this id.</p>;
  if (!v) return <p>Loading run…</p>;

  const open = v.invitations.filter((i) => i.status === 'OPEN').length;
  const runErrors = v.messages.filter((m) => m.kind === 'error' && !m.invite_id);

  return (
    <>
      <div className="runhead">
        <h1>Run {v.run_id}</h1>
        <p className="muted" aria-live="polite">
          {v.status === 'complete'
            ? 'Complete. The summary has been sent.'
            : `${open} of ${v.invitations.length} still in talks. This page updates on its own.`}
        </p>
      </div>

      <table className="ledger">
        <thead>
          <tr>
            <th scope="col">Invite</th>
            <th scope="col">Creator</th>
            <th scope="col">Offer (standard → max)</th>
            <th scope="col">Status</th>
            <th scope="col">Final fee</th>
          </tr>
        </thead>
        <tbody>
          {v.invitations.map((i) => (
            <tr key={i.invite_id}>
              <td data-label="Invite">{i.invite_id}</td>
              <td data-label="Creator">{i.creator_name}</td>
              <td data-label="Offer (standard → max)" className="wide">
                <div className="offer">
                  <div
                    className={`track${i.status === 'CONFIRMED' ? ' done' : ''}`}
                    role="img"
                    aria-label={`Offer ${inr(i.offer_on_table)}, standard ${inr(i.standard_fee)}, max ${inr(i.max_fee)}`}
                  >
                    <span className="fill" style={{ width: `${pct(i)}%` }} />
                    <span className="marker" style={{ left: `${pct(i)}%` }} />
                  </div>
                  <small>
                    {inr(i.offer_on_table)} on the table · {inr(i.standard_fee)} → max {inr(i.max_fee)}
                  </small>
                </div>
              </td>
              <td data-label="Status">
                <span className={`badge s-${i.status}`} aria-live="polite">
                  {LABEL[i.status] ?? i.status}
                </span>
              </td>
              <td data-label="Final fee" className="num">
                {i.status === 'CONFIRMED' && i.fee != null ? i.fee : '-'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {v.summary_text && (
        <section className="summary" aria-labelledby="summary-h">
          <h2 id="summary-h">Creator outreach summary</h2>
          <pre>{summaryLines(v.summary_text)}</pre>
          <button
            type="button"
            onClick={() =>
              navigator.clipboard
                .writeText(summaryLines(v.summary_text!))
                .then(() => setCopied(true))
                .catch(() => {})
            }
          >
            {copied ? 'Copied' : 'Copy summary'}
          </button>
        </section>
      )}

      <h2 style={{ marginTop: 32 }}>Email threads</h2>
      <div className="threads">
        {v.invitations.map((i) => (
          <Thread key={i.invite_id} runId={runId} inv={i} messages={v.messages.filter((m) => m.invite_id === i.invite_id)} onSent={load} />
        ))}
      </div>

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
        <span className="count">
          {messages.length} {messages.length === 1 ? 'entry' : 'entries'}
        </span>
      </summary>
      <div className="thread">
        {messages.map((m, k) => (
          <MessageView key={k} m={m} />
        ))}
        {inv.status === 'OPEN' && (
          <form className="simulate" onSubmit={send}>
            <label htmlFor={`reply-${inv.invite_id}`}>Send test reply as {inv.creator_name}</label>
            <textarea
              id={`reply-${inv.invite_id}`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="e.g. Can you do 12,000?"
            />
            <div className="row">
              <button type="submit" className="quiet" disabled={busy || !text.trim()}>
                {busy ? 'Sending…' : 'Send test reply'}
              </button>
              {note && (
                <span className="muted" role="status">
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

function MessageView({ m }: { m: Msg }) {
  if (m.kind === 'label') {
    const c = m.meta as { intent?: string; fee?: number | null; extraRequests?: string[] } | null;
    return (
      <article className="msg label">
        <header>
          <strong>Reply labelled</strong>
          <small>{time(m.created_at)}</small>
        </header>
        <span>
          intent {c?.intent ?? '?'} · fee {c?.fee ?? 'none'}
          {c?.extraRequests?.length ? ` · asks for ${c.extraRequests.join(', ')}` : ''}
        </span>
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
  return (
    <article className={`msg ${m.direction}`}>
      <header>
        <strong>{m.subject ?? (m.direction === 'in' ? 'Reply' : m.kind)}</strong>
        <small>
          {m.direction === 'in' ? `from ${m.from_addr ?? 'creator'}` : `to ${m.to_addr}`} · {time(m.created_at)}
          {m.direction === 'out' && (m.delivered ? ' · sent' : skipped ? ' · logged only (test address)' : failed ? ` · not sent: ${failed}` : '')}
        </small>
      </header>
      {m.body && <pre>{m.body}</pre>}
    </article>
  );
}
