import type { CSSProperties } from 'react';
import Link from 'next/link';
import { UploadForm } from './upload-form';
import { FeeRule } from './fee-rule';

const d = (n: number) => ({ '--d': n }) as CSSProperties;
const i = (n: number) => ({ '--i': n }) as CSSProperties;

// The brief's own summary lines: what the manager receives once every invitation has settled.
const SAMPLE = [
  { id: 'INV-001', status: 'CONFIRMED', fee: '12000' },
  { id: 'INV-002', status: 'DECLINED', fee: '-' },
  { id: 'INV-003', status: 'NO_RESPONSE', fee: '-' },
  { id: 'INV-004', status: 'ESCALATED', fee: '-' },
];

export default function Home() {
  return (
    <>
      <div className="frame">
        <header className="bar">
          <Link className="wordmark" href="/">
            <span className="leaf" aria-hidden="true" />
            Glowleaf
          </Link>
          <a className="quiet" href="/Glowleaf_Input_Template.xlsx" download>
            Roster template (.xlsx)
          </a>
        </header>

        <main>
          <section className="hero" aria-labelledby="title">
            <div>
              <h1 id="title" className="enter" style={d(0)}>
                Glowleaf creator outreach
              </h1>
              <p className="lede enter" style={d(1)}>
                Upload the campaign roster. Every creator gets their standard fee offer by email, and you&apos;ll get one summary within 2 hours.
              </p>
              <div className="enter" style={d(2)}>
                <UploadForm />
              </div>
            </div>

            <figure className="artefact enter" style={d(3)} aria-labelledby="artefact-cap">
              <div className="meta">
                <span>
                  From <b>Glowleaf Outreach</b> to the brand manager
                </span>
                <span className="subject">Creator outreach summary</span>
              </div>
              <ol className="lines" aria-label="One line per invitation">
                {SAMPLE.map((l, k) => (
                  <li key={l.id} style={i(k)}>
                    <span>{l.id}</span>
                    <span className="flip">
                      <span className="was" aria-hidden="true">
                        In talks
                      </span>
                      <span className={`now st-${l.status}`}>{l.status}</span>
                    </span>
                    <span className="fee">{l.fee}</span>
                  </li>
                ))}
              </ol>
              <figcaption id="artefact-cap" className="foot">
                Sample of the one email you get when every invitation has settled.
              </figcaption>
            </figure>
          </section>
        </main>
      </div>

      <section className="band" aria-labelledby="rule-h">
        <div className="frame rule-sec">
          <div className="copy">
            <h2 id="rule-h">Never above the approved fee</h2>
            <p>
              Each creator has a standard fee and a maximum you approved. Asks up to the maximum are agreed. Above it, the system comes back once with
              the maximum, then politely declines, whatever is said about followers or other offers.
            </p>
            <p>Drag Riya&apos;s ask. This runs the same rules the app uses.</p>
          </div>
          <FeeRule />
        </div>
      </section>

      <section className="frame flow" aria-labelledby="flow-h">
        <h2 id="flow-h">After you upload</h2>
        <ol className="timeline">
          <li>
            <span className="when">Now</span>
            <span className="what">Offers go out</span>
            <p>Every creator is emailed their standard fee. Each subject starts with the invite ID, like [INV-001].</p>
          </li>
          <li>
            <span className="when">Any reply</span>
            <span className="what">Answered within the rule</span>
            <p>A clear yes confirms. Exclusivity or reuse in ads comes to you as ESCALATION [INV-004], neither agreed nor refused.</p>
          </li>
          <li>
            <span className="when">25 min</span>
            <span className="what">One reminder</span>
            <p>Silence gets a single reminder with the fee on the table, then NO_RESPONSE and no more email.</p>
          </li>
          <li>
            <span className="when">2 hours</span>
            <span className="what">One summary, at most</span>
            <p>Creator outreach summary arrives the moment the last invitation settles, one line each.</p>
          </li>
        </ol>
      </section>

      <footer className="frame closing">
        <span className="big" aria-hidden="true">
          Glowleaf
        </span>
        <p>Creator outreach for a direct-to-consumer skincare brand in Mumbai. Nothing above the fee you approved, ever.</p>
      </footer>
    </>
  );
}
