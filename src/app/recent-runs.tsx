'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type Run = {
  run_id: string;
  created_at: string;
  status: string;
  campaign: string | null;
  total: number;
  open: number;
  confirmed: number;
  declined: number;
  no_response: number;
  escalated: number;
  test: boolean;
};

const when = (iso: string) => {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? `Today, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + `, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
};
const SHOW = 6;

/** The home page's list of outreach runs, newest first. Test runs (all creators on example.com) hidden by default. */ // taste-skill-ignore: describes the test-run filter, not sample data
export function RecentRuns() {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [withTests, setWithTests] = useState(false);

  useEffect(() => {
    fetch('/api/runs', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => (j.ok ? setRuns(j.runs) : setFailed(true)))
      .catch(() => setFailed(true));
  }, []);

  const shown = (runs ?? []).filter((r) => withTests || !r.test);
  const hiddenTests = (runs ?? []).filter((r) => r.test).length;

  return (
    <section className="frame outreach" aria-labelledby="outreach-h">
      <div className="outreach-head">
        <h2 id="outreach-h">Your outreach</h2>
        <div className="row">
          {hiddenTests > 0 && (
            <label className="check small">
              <input type="checkbox" checked={withTests} onChange={(e) => setWithTests(e.target.checked)} />
              Show test runs ({hiddenTests})
            </label>
          )}
          <Link href="/conversations">All conversations</Link>
        </div>
      </div>

      {failed && <p className="note">Runs could not be loaded right now. Uploading still works.</p>}
      {!failed && runs === null && <p className="note">Loading runs…</p>}
      {!failed && runs !== null && shown.length === 0 && (
        <p className="empty">No outreach yet. Upload a roster above and each campaign will appear here.</p>
      )}

      {shown.length > 0 && (
        <ul className="runs">
          {shown.slice(0, SHOW).map((r) => {
            const settled = r.total - r.open;
            return (
              <li key={r.run_id}>
                <Link href={`/runs/${r.run_id}`} className="run-row">
                  <span className="run-name">
                    <strong>{r.campaign ?? 'Creator outreach'}</strong>
                    <small>{when(r.created_at)}</small>
                  </span>
                  <span className="run-bar" aria-hidden="true">
                    <span style={{ width: `${(r.confirmed / Math.max(r.total, 1)) * 100}%` }} className="seg c" />
                    <span style={{ width: `${(r.escalated / Math.max(r.total, 1)) * 100}%` }} className="seg e" />
                    <span style={{ width: `${((r.declined + r.no_response) / Math.max(r.total, 1)) * 100}%` }} className="seg d" />
                  </span>
                  <span className="run-count">
                    {settled} of {r.total} settled
                    <small>
                      {r.confirmed} confirmed{r.escalated ? `, ${r.escalated} escalated` : ''}
                    </small>
                  </span>
                  <span className={`pill ${r.status === 'complete' ? 's-CONFIRMED' : 's-OPEN'}`}>{r.status === 'complete' ? 'Summary sent' : 'In progress'}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
