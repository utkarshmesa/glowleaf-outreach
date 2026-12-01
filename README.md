# Glowleaf creator outreach

The Glowleaf brand manager uploads a creator roster (.xlsx). The app then:

1. Emails every creator an offer at their standard fee.
2. Negotiates by email within fixed fee rules.
3. Escalates out-of-scope requests to the manager.
4. Sends one `Creator outreach summary` email within 2 hours.

- **Live:** https://glowleaf-outreach-seven.vercel.app (no login)
- **Health:** https://glowleaf-outreach-seven.vercel.app/api/health. Its `commit` is the deployed git SHA.
- **Brief and rubric:** [docs/brief.md](docs/brief.md), [docs/grading.md](docs/grading.md)
- **Design and decisions:** [docs/plans/](docs/plans/), [docs/decisions.md](docs/decisions.md), [docs/components-map.png](docs/components-map.png)

## Input format

The file is an Excel workbook with two sheets. The template is at [fixtures/Glowleaf_Input_Template.xlsx](fixtures/Glowleaf_Input_Template.xlsx), and the app also serves it at `/Glowleaf_Input_Template.xlsx`.

| Sheet | Columns |
|---|---|
| `Creators` | `creator_id, name, email, niche, standard_fee, max_fee` |
| `Invitations` | `invite_id, creator_id, campaign, deliverables, post_deadline, manager_email` |

The parser is forgiving about how a sheet is laid out:
- Sheet names and headers can be in any case and have extra spaces.
- Blank rows are skipped.
- Email cells can be hyperlinks.
- Deadlines can be real Excel dates.
- Fees can be written as text (`10,000`, `₹14,000`, `INR 8000`).

It is strict about content. Any of these rejects the whole file with `400 {ok:false, errors:[...]}`, and **no email goes to any creator**:
- a missing sheet or column, or an empty sheet
- an invitation for an unknown creator
- a creator with no email, or an invalid one
- an invitation with no manager email
- an invalid fee, or `max_fee` below `standard_fee`
- a duplicate ID, or a file that isn't a workbook

Each error names the sheet, the row and the problem. Any manager email that can be read from the file also gets the list of errors.

## How the rules map to code

All fee decisions live in one pure function file, [src/lib/engine/negotiation.ts](src/lib/engine/negotiation.ts).

| Brief rule | Engine behaviour |
|---|---|
| Offer the standard fee | The first offer is exactly `standard_fee`. |
| Asks up to max can be agreed | The engine agrees that fee and asks for a "yes". A deal exists only on a clear yes to a specific fee. |
| Ask above max: come back once with max | It sends one counter at `max_fee`. A second over-max ask gets a polite no, and the invite is `DECLINED`. |
| Never go beyond max | No fee above `max_fee` is ever put in an email or confirmed. This is checked by a 2,000-run random invariant test. |
| Exclusivity or ad reuse not in the brief | The engine neither agrees nor refuses. It sends a holding email to the creator and an `ESCALATION [INV-xxx]` email to the manager, and the invite is `ESCALATED`. |
| Unclear reply | One clarification, quoting the offer currently on the table. If it is still unclear, the reply counts as a no and the invite is `DECLINED`. |
| No reply | One reminder in total, then `NO_RESPONSE` and no further contact. This also applies to a creator who replied earlier and then went silent. |
| "Don't email me again" | The invite becomes `DECLINED` and no further email is ever sent to that creator. |
| One summary within 2 hours | It is sent once, when every invite is final. A 100-minute deadline timer closes anything still open, so the summary is guaranteed. |

**The AI only labels replies.** The classifier ([src/lib/ai/classify.ts](src/lib/ai/classify.ts)) returns an intent, a fee and any extra requests.
- It never writes email text, picks a fee or decides an action. Every email is a fixed template in [src/lib/email/format.ts](src/lib/email/format.ts).
- If the model fails, the reply is labelled "unclear", which is the safe path.
- Opt-outs ("stop", "unsubscribe") are caught by a plain rule before the model is called.

### Exact output formats

- **Summary subject:** `Creator outreach summary`. There is one line per invitation, in sheet order:
  ```
  INV-001 | CONFIRMED | 12000
  INV-002 | DECLINED | -
  INV-003 | NO_RESPONSE | -
  INV-004 | ESCALATED | -
  ```
- **Escalation subject:** `ESCALATION [INV-004]`. Set `ESCALATION_SUBJECT_STYLE=prefixed` to get `[INV-004] ESCALATION [INV-004]` instead.
- **Every email to a creator** has a subject starting with `[<invite_id>]`.

## Architecture

```
upload ─▶ parse ─▶ createRun ─▶ startRun (offers, timers, 100-min deadline)

/api/inbound (Resend webhook) ─┐
/api/runs/:id/reply (test)    ─┼─▶ applyEvent(runId, inviteId, event)
/api/timer (QStash)           ─┘     load → engine decides → save if seq unchanged
                                     → send emails → schedule next timer
                                     → summary once every invite is final
```

- **Concurrency:** each invite has a `seq` counter. A save only succeeds if `seq` hasn't changed, so two events can never overwrite each other. A timer carries the `seq` it was scheduled at and does nothing if `seq` has moved on.
- **Duplicates and failures:** duplicate inbound webhooks are ignored. Sends are retried a bounded number of times and never throw.

**Stack:**
- Next.js 16 (App Router), deployed on Vercel
- Neon Postgres
- Upstash QStash for delayed calls
- Resend for sending and receiving email
- AI SDK 7, calling Gemini directly with the `@ai-sdk/google` provider. AI Gateway is still supported via `AI_MODEL=provider/model`, but it needs a card on the Vercel team.
- ExcelJS for spreadsheets, Zod for validation, Vitest for tests
- Plain CSS

## API

| Route | Request | Success | Failure |
|---|---|---|---|
| `POST /api/upload` | multipart (any file field) or raw .xlsx body; optional `fast=1` | `200 {ok:true, run_id, status_url, invitations:[{invite_id, creator_id, offered_fee}]}` | `400 {ok:false, errors:[{code, message, sheet?, row?, field?}]}` · `413` · `500` |
| `GET /api/runs/:id` | | `200 {ok, run_id, status, summary_text, invitations[], escalations[], messages[]}` | `404` |
| `POST /api/runs/:id/reply` | `{invite_id, text}`, a simulated creator reply | `200 {ok:true, status}` | `400` · `403` (`ALLOW_SIMULATE=false`) · `404` |
| `POST /api/inbound` | Resend `email.received` webhook | `200` | `401` bad signature |
| `POST /api/timer` | QStash signed call | `200` | `401` · `500` (QStash retries) |
| `GET /api/health` | | `200 {ok, commit, config:{db, email, ai, timers}}` | |

Two screens sit on top of this: `/` uploads a roster, and `/runs/:id` shows a live ledger with each email thread and the summary.

## Testing

```bash
npm test                                              # unit + route tests
npm run fixtures                                      # regenerate fixtures/*.xlsx
BASE_URL=<url> npm run smoke                          # full end-to-end run (fast timers, ~5–8 min)
BASE_URL=<url> SMOKE_QUICK=1 npm run smoke            # invalid files + one valid upload only
npx tsx --env-file=.env.local tests/ai/classify.eval.ts   # live classifier eval (30 cases, target ≥ 95%)
TEST_DATABASE_URL=<neon branch> npx vitest run tests/db.test.ts   # real Postgres (compare-and-set race, dedupe)
```

**Fixtures** in `fixtures/`:
- **Valid:** `valid-template`, `valid-five` (INV-001…005), `valid-messy`.
- **One problem each:** `missing-creators`, `missing-invitations`, `unknown-creator`, `creator-no-email`, `invite-no-manager`, `empty-sheets`, `bad-fee`, `max-below-standard`, `duplicate-ids`, `not-excel`.

They all use `example.com` addresses. The app never sends to reserved domains; it only logs those emails, so tests and demos cost no email quota.

**Fast mode:** tick "Fast demo timing", or send `fast=1`, to use 2-minute reply timers and an 8-minute deadline instead of 25 and 100 minutes.

## Environment variables

| Name | Purpose |
|---|---|
| `DATABASE_URL` | Neon Postgres. The schema is in [db/schema.sql](db/schema.sql). |
| `QSTASH_TOKEN`, `QSTASH_URL`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` | Timers. These come from the Upstash Vercel integration. |
| `RESEND_API_KEY`, `EMAIL_FROM`, `INBOUND_DOMAIN`, `RESEND_WEBHOOK_SECRET` | Sending, per-invite reply addresses (`r-<token>@INBOUND_DOMAIN`) and inbound webhook verification. |
| `AI_MODEL` | Classifier model. A plain Gemini id (`gemini-4-hydrogen`) calls Google directly. A `provider/model` id (`google/gemini-4-hydrogen`) goes through Vercel AI Gateway, which needs a card on file. |
| `GOOGLE_GENERATIVE_AI_API_KEY` or `GOOGLE_API_KEY` | Gemini API key, used when `AI_MODEL` is a plain Gemini id. |
| `REPLY_TIMEOUT_MIN` (25), `RUN_DEADLINE_MIN` (100) | Optional timing overrides. |
| `ESCALATION_SUBJECT_STYLE` | `prefixed` adds the invite id in front of the escalation subject. |
| `ALLOW_SIMULATE` | `false` disables the test-reply route. |
| `EMAIL_MODE` | `log` logs every email instead of sending it. |
| `EMAIL_PACE_MS` (600) | Gap between first offers, to stay under Resend's rate limit. |

Secrets live in Vercel only. `.env*` is git-ignored.

## Local development

```bash
npm install
npx vercel link && npx vercel env pull   # sensitive values (DATABASE_URL etc.) must be added to .env.local by hand
npm run dev
```

For local timers, run the QStash dev server (`npx @upstash/qstash-cli dev`), then set `QSTASH_URL` to it and `APP_URL=http://localhost:3000`.
