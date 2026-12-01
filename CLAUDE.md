@AGENTS.md

# Glowleaf creator outreach

MESA Term 2 mid-term build (Section B). A public Next.js app on Vercel.

1. The brand manager uploads a creator roster (.xlsx).
2. The app emails every creator an offer and negotiates within fixed fee rules.
3. It escalates out-of-scope requests to the manager.
4. It sends one `Creator outreach summary` email within 2 hours.

An **automated script grades it**, so exact formats and robust error handling matter more than polish.

- Brief: `docs/brief.md`
- Rubric: `docs/grading.md`
- Plan to follow task by task: `docs/plans/2026-12-01-glowleaf-outreach-plan.md`
- Architecture picture: `docs/components-map.png` (also `.html`)
- Why things are the way they are (nine checks, choices, open decisions D1–D5): `docs/decisions.md`
- Screen design direction and colour tokens: `docs/design.md`
- Original brief PDF and grading screenshot: `docs/brief.pdf`, `docs/grading.png`
- Official input template: `fixtures/Glowleaf_Input_Template.xlsx` (the parser must accept it unchanged)

## Non-negotiables (never trade these away)

- **No fee above `max_fee` is ever sent or confirmed.** The negotiation engine (`src/lib/engine/negotiation.ts`) is the only place fees are decided. Keep its 2,000-run invariant test green.
- **The LLM only labels replies** (intent, fee, extra requests). It never writes email text, never picks a fee, never decides an action. All emails are fixed templates in `src/lib/email/format.ts`.
- **Exact output strings:**
  - Summary subject: `Creator outreach summary`.
  - Lines: `INV-001 | CONFIRMED | 12000`, `INV-002 | DECLINED | -`, `INV-003 | NO_RESPONSE | -`, `INV-004 | ESCALATED | -`.
  - Escalation subject: `ESCALATION [INV-004]`.
  - Every creator email subject starts with `[<invite_id>]`.
  - Never change these without updating the format tests and asking first.
- **Invalid roster → `400 {ok:false, errors:[...]}` and zero emails to creators.** The app must never crash on bad input.
- **No login wall.** Production Deployment Protection stays off.

## Architecture (keep it this simple)

- `applyEvent(runId, inviteId, event)` in `src/lib/apply.ts` is the single entry point. It loads → decides (engine) → saves with compare-and-set on `seq` → sends emails → schedules the next timer.
- Callers: `/api/inbound` (Resend webhook), `/api/runs/[id]/reply` (test replies), `/api/timer` (QStash).
- Timers are QStash delayed calls carrying `seq`. A timer whose `seq` no longer matches does nothing. One deadline timer per run (100 min) closes everything and sends the summary.
- Stack: Next.js 16 App Router, AI SDK 7 calling Gemini directly via `@ai-sdk/google` (owner's choice; AI Gateway needs a card on file and still works with a `provider/model` AI_MODEL), Resend, Upstash QStash, Neon Postgres, ExcelJS, Zod, Vitest, plain CSS.
- **Do not add:** Vercel Workflow, queues, ORMs, auth, Tailwind, animation libraries, state managers, or any new dependency without a stated reason.

## How to work

- Follow the plan **one task at a time**. Write the failing test, make it pass, then commit. Stop at the end of each task and summarise what changed.
- **Verify library APIs against the installed docs/types before writing code.** Don't write from memory; the plan marks the places to check.
  - `node_modules/next/dist/docs/`
  - `node_modules/ai/docs/`
  - `node_modules/resend` types (`webhooks.verify`, `emails.receiving.get`)
  - `node_modules/@upstash/qstash` types (`publishJSON`, `Receiver`)
  - If the installed API differs from the plan, follow the installed API and note it in the commit.
- Default Node.js runtime only (no `runtime = 'edge'`).
- Prefer the simpler option whenever two approaches both meet the brief.
- Never print or commit secrets. `.env*` stays out of git. Use `vercel env add` / `vercel env pull`.

## Commands

```bash
npm run dev                      # local app
npm test                         # all unit tests (must be green before every commit)
npm run fixtures                 # regenerate fixtures/*.xlsx
BASE_URL=<url> npm run smoke     # end-to-end check against a deployment
npx tsx --env-file=.env.local tests/ai/classify.eval.ts   # live classifier eval (needs AI_MODEL + GOOGLE_GENERATIVE_AI_API_KEY)
```

## Definition of done (for the whole build)

- `npm test` is green.
- The smoke test passes against production.
- `/api/health` shows every config value true, and its `commit` equals `git rev-parse HEAD`.
- The live URL, repo and demo video each open in a logged-out browser.
