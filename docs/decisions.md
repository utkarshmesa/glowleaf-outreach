# Decisions and reasoning

Context Claude Code should know but shouldn't re-argue. If something here conflicts with the plan, the plan wins for *how*; this file explains *why*.

## Section and case

Section B: **Glowleaf Skincare**, creator fee negotiation by email. Section A (Basil & Brass, RSVP headcount) is a different brief and not ours.

## Root causes the build fixes (from the brief)

| Tag | Root cause | Evidence in brief | What fixes it |
|---|---|---|---|
| RC1 | No fee guardrail | "About one deal in four closes above the approved rate" | Deterministic engine; never above `max_fee`; one counter at max, then a polite no |
| RC2 | Manager is the bottleneck | "~9 days to lock a campaign"; manager negotiates every fee herself | Automated offers and replies; the manager only handles escalations |
| RC3 | No account of who's being chased | "She should not have to wonder who is still being chased" | Timers (1 reminder → NO_RESPONSE), status page, one summary email |

**Guard (red line):** never above `max_fee`, and the AI writes nothing that gets sent.

## Nine checks (MESA Lecture 1)

| Group | Check | Verdict | Reason |
|---|---|---|---|
| Kill switch | 01 Problem real | Yes | 9 days per campaign; 25% of deals over the approved rate |
| | 02 Workflow repeated | Yes | ~4 campaigns/month × 12–15 creators ≈ 50–60 negotiations/month |
| | 03 Input available | Yes | Roster template exists; replies arrive by email |
| Sizing | 04 Output valuable | Yes | The manager acts on confirmations and escalations |
| | 05 Impact measurable | Yes | Time to lock; % of deals above max |
| | 08 ROI worth it | Partial | Low build cost; no figure for the manager's time |
| Boundary | 06 Failure risk OK | Partial | A misread "yes" could confirm a deal, so a deal needs an explicit yes plus a confirmation email |
| | 07 Judgment protected | Yes | Exclusivity / ad reuse always go to the manager |
| | 09 Owner clear | Yes | Each invitation names its manager email |

**Verdict:** build, with a human at the escalations. System type: workflow automation plus a narrow AI step that labels replies (not an agent).

## Five pre-build decisions

1. **Outcome:** After this system runs, the Glowleaf brand manager will have every creator in a campaign either confirmed at or below their approved fee, or clearly accounted for, within 2 hours of uploading the roster instead of about 9 days, with 0 deals above the approved maximum.
2. **Baseline:** ~9 days per campaign; ~25% of deals above the approved rate; the manager handles all 12–15 creators herself.
3. **Workflow change:** the manager stops negotiating. She uploads, handles escalations, and reads one summary.
4. **Measurement:**
   - Primary: time from upload to summary.
   - Hard rule: confirmed fees above max must be 0, checked from the message log.
   - Secondary: confirmation rate and escalation rate.
5. **Kill criterion:** stop and redesign if any outgoing email or confirmed deal goes above max, the classifier eval scores below 90%, or the smoke run misses the 2-hour summary.

## Choices made during brainstorming (and why)

- **No human approval on each email.** That would bring the 9-day bottleneck back. The human sits at the escalations only.
- **AI labels, code decides.** We rejected an LLM agent (it can't guarantee the fee limit) and regex only (fails on "1.2L", "maybe after Diwali").
- **Fixed email templates.** The AI never writes text that a creator or manager reads.
- **A test-reply route** (`POST /api/runs/:id/reply`), because grader test files likely use example.com addresses that can't reply. It sits behind `ALLOW_SIMULATE`.
- **A status API returning `summary_text`**, so a script can check results even when the manager's email is undeliverable.
- **Reserved domains** (example.com, .test, …) are logged, never sent to. This protects Resend's quota and sender reputation.
- **Silence after a reply** still gets the single reminder, then NO_RESPONSE. Document this in the README.
- **An ask within max is agreed, then confirmed.** "Can you do 12k?" → "12k works, please confirm" → "yes" → CONFIRMED. "I'll do it for 12k" (a clear yes to a specific fee) confirms directly.
- **Opt-out** gives status DECLINED with no further email (not even an acknowledgement).
- **Unclear twice** gives DECLINED, with a short polite closing email.
- **Escalated invitations stop.** The system sends a "checking with our team" holding email, and the manager replies to the creator herself (outside the MVP).
- **Simplification pass (v2):**
  - Dropped Vercel Workflow for `applyEvent` + QStash timers + `seq` checks.
  - Dropped Motion/GSAP for CSS transitions.
  - Plain error list instead of cell highlighting.
  - `<details>` instead of a drawer.
- **Possible later extra (not in MVP):** one-click "Accept INR X / Decline" links in emails.

## Open decisions (owner: Utkarsh)

| # | Decision | Default if undecided |
|---|---|---|
| D1 | Sending domain for Resend (needed to email real creators) | Buy a cheap domain; fallback Gmail SMTP + `.resend.app` reply-to |
| D2 | Escalation subject form | `ESCALATION [INV-004]` (`ESCALATION_SUBJECT_STYLE=prefixed` → `[INV-004] ESCALATION [INV-004]`) |
| D3 | LLM model | Small, fast model from the AI Gateway list, env `AI_MODEL` |
| D4 | HTTP codes | 200 valid, 400 invalid |
| D5 | Resend free = 100 emails/day incl. received | Consider Pro for grading week |
| Q | How the grader sends creator replies | Unknown; support real email + test route + status API |

## Risks to watch

- Resend daily cap during grading.
- New-domain emails landing in spam.
- Grader file format quirks (handled by a tolerant parser and the messy fixture).
- QStash can only reach the production URL; preview deployments are protected.
