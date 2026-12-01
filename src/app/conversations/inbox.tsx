'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { LABEL, MessageView, type Msg } from '../runs/[id]/live';

type Conv = {
  run_id: string;
  invite_id: string;
  creator_name: string;
  creator_email: string;
  campaign: string;
  status: string;
  final_fee: number | null;
  run_at: string;
  last_direction: 'in' | 'out' | null;
  last_kind: string | null;
  last_subject: string | null;
  last_body: string | null;
  last_at: string | null;
  sent: number;
  replies: number;
  test: boolean;
};
type Filter = 'all' | 'replies' | 'attention';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'replies', label: 'Has replies' },
  { id: 'attention', label: 'Needs you' },
];
const LIST_POLL_MS = 10000;
const THREAD_POLL_MS = 5000;
const keyOf = (c: { run_id: string; invite_id: string }) => `${c.run_id}/${c.invite_id}`;
const ago = (iso: string | null) => {
  if (!iso) return '';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
};
const snippet = (c: Conv) => {
  if (!c.last_kind) return 'Nothing sent yet';
  const who = c.last_direction === 'out' ? 'You: ' : c.last_kind === 'auto_reply' ? 'Automatic reply: ' : `${c.creator_name.split(' ')[0]}: `;
  const text = c.last_direction === 'in' ? (c.last_body ?? '') : (c.last_subject ?? '').replace(/^\[[^\]]+\]\s*/, '');
  return who + text.replace(/\s+/g, ' ').slice(0, 110);
};

export function Inbox() {
  const [list, setList] = useState<Conv[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [withTests, setWithTests] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    const load = () =>
      fetch('/api/conversations', { cache: 'no-store' })
        .then((r) => r.json())
        .then((j) => {
          if (stopped) return;
          if (j.ok) {
            setList(j.conversations);
            setFailed(false);
            // On a wide screen, open the latest real conversation so the thread pane is never blank.
            const latest = (j.conversations as Conv[]).find((c) => !c.test);
            if (latest && window.matchMedia('(min-width: 961px)').matches) setOpen((o) => o ?? keyOf(latest));
          } else setFailed(true);
        })
        .catch(() => {
          if (!stopped) setFailed(true);
        });
    load();
    const t = setInterval(load, LIST_POLL_MS);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, []);

  const hiddenTests = (list ?? []).filter((c) => c.test).length;
  const shown = useMemo(
    () =>
      (list ?? [])
        .filter((c) => withTests || !c.test)
        .filter((c) => (filter === 'replies' ? c.replies > 0 : filter === 'attention' ? c.status === 'ESCALATED' || c.status === 'OPEN' : true)),
    [list, filter, withTests],
  );
  const current = (list ?? []).find((c) => keyOf(c) === open) ?? null;

  return (
    <div className={`inbox${current ? ' has-open' : ''}`}>
      <section className="inbox-list panel" aria-labelledby="inbox-h">
        <div className="panel-head">
          <h1 id="inbox-h">Conversations</h1>
          <p>Every email the app sent to creators, and every reply that came back.</p>
        </div>
        <div className="filters" role="toolbar" aria-label="Filter conversations">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" className={`chip${filter === f.id ? ' on' : ''}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
          {hiddenTests > 0 && (
            <label className="check small">
              <input type="checkbox" checked={withTests} onChange={(e) => setWithTests(e.target.checked)} />
              Test runs ({hiddenTests})
            </label>
          )}
        </div>

        {failed && <p className="empty">Conversations could not be loaded. Retrying…</p>}
        {!failed && list === null && <p className="empty">Loading conversations…</p>}
        {!failed && list !== null && shown.length === 0 && (
          <p className="empty">
            {filter === 'all' ? 'No conversations yet. Upload a roster and the emails will appear here.' : 'Nothing matches this filter.'}
          </p>
        )}

        <ul className="convs">
          {shown.map((c) => (
            <li key={keyOf(c)}>
              <button type="button" className={`conv${open === keyOf(c) ? ' selected' : ''}`} onClick={() => setOpen(keyOf(c))} aria-current={open === keyOf(c) ? 'true' : undefined}>
                <span className="conv-top">
                  <strong>{c.creator_name}</strong>
                  <small>{ago(c.last_at ?? c.run_at)}</small>
                </span>
                <span className="conv-mid">
                  <span>
                    {c.invite_id}, {c.campaign}
                  </span>
                  <span className={`pill s-${c.status}`}>{LABEL[c.status] ?? c.status}</span>
                </span>
                <span className={`conv-snip${c.last_direction === 'in' ? ' from-them' : ''}`}>{snippet(c)}</span>
                <span className="conv-counts">
                  {c.sent} sent, {c.replies} {c.replies === 1 ? 'reply' : 'replies'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="inbox-thread panel" aria-label="Conversation">
        {current ? <Thread key={keyOf(current)} conv={current} onBack={() => setOpen(null)} /> : <p className="empty pick">Choose a conversation to read the full thread.</p>}
      </section>
    </div>
  );
}

function Thread({ conv, onBack }: { conv: Conv; onBack: () => void }) {
  const [messages, setMessages] = useState<Msg[] | null>(null);

  useEffect(() => {
    let stopped = false;
    const load = () =>
      fetch(`/api/runs/${conv.run_id}`, { cache: 'no-store' })
        .then((r) => r.json())
        .then((j) => {
          if (!stopped && j.ok) setMessages((j.messages as Msg[]).filter((m) => m.invite_id === conv.invite_id));
        })
        .catch(() => {});
    load();
    const t = setInterval(load, THREAD_POLL_MS);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [conv.run_id, conv.invite_id]);

  return (
    <>
      <div className="thread-head">
        <button type="button" className="back" onClick={onBack}>
          Back to conversations
        </button>
        <div>
          <h2>{conv.creator_name}</h2>
          <p>
            {conv.creator_email}, {conv.invite_id}, {conv.campaign}
          </p>
        </div>
        <div className="thread-meta">
          <span className={`pill s-${conv.status}`}>{LABEL[conv.status] ?? conv.status}</span>
          {conv.status === 'CONFIRMED' && conv.final_fee != null && <strong>INR {conv.final_fee.toLocaleString('en-IN')}</strong>}
          <Link href={`/runs/${conv.run_id}`}>Open the run</Link>
        </div>
      </div>
      <div className="thread" aria-live="polite">
        {messages === null && <p className="note">Loading the thread…</p>}
        {messages?.length === 0 && <p className="note">No emails in this thread yet.</p>}
        {messages?.map((m, k) => (
          <MessageView key={k} m={m} />
        ))}
      </div>
    </>
  );
}
