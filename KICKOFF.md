# Starting the build in Claude Code

## 0. Before you open Claude Code (start these now; some take time)

1. **Domain + Resend (D1).** Buy a domain, add it in Resend, and add the DNS records for sending **and** receiving on a subdomain such as `mail.yourdomain.com`. DNS can take minutes to hours, so start this first.
2. **Resend plan (D5).** The free plan sends 100 emails a day, and received emails count. Decide whether to upgrade for grading week.
3. **Logins:** `gh auth login`, `vercel login`.
4. **Ask your instructor** how the test script will send creator replies (see the message at the bottom). The answer decides how much the email-receiving part matters.

## 1. Create the project inside this folder, then move the pack into it

`create-next-app` refuses to run in a folder that already has files like `CLAUDE.md`, so scaffold into a subfolder and move the pack in:

```powershell
cd "C:\Users\utkar\MesaAi\Term 2 Midterm"
npx create-next-app@latest glowleaf-outreach --ts --app --src-dir --eslint --no-tailwind --import-alias "@/*" --use-npm
Move-Item CLAUDE.md, KICKOFF.md, docs, fixtures glowleaf-outreach\
cd glowleaf-outreach
claude
```

(Or open Claude Code in `Term 2 Midterm` and say: "Do step 1 of KICKOFF.md".)

`CLAUDE.md` imports `@AGENTS.md`, which Next.js writes when you first run `npm run dev`. Run `npm run dev` once (then stop it) so Claude Code also gets the version-matched Next.js docs rules.

## 2. First prompt (paste into Claude Code)

> Read CLAUDE.md, docs/brief.md, docs/grading.md and docs/plans/2026-12-01-glowleaf-outreach-plan.md. Then execute **Task 1 only**, following its steps exactly: install the listed packages, add the Vitest config and scripts, create /api/health, create the public GitHub repo, and link and deploy to Vercel. Use plan mode first and show me the steps before running anything that creates accounts, repos or deployments. Stop after Task 1 and tell me the production URL and what I need to do in the Vercel dashboard (turn off Deployment Protection).

## 3. Prompt for every next task

> Execute **Task N** from the plan. Follow TDD: write the tests from the plan, run them and confirm they fail, implement, run them and confirm they pass, run the full `npm test`, then commit with the message in the plan. Before writing code that uses a library (Next, AI SDK, Resend, QStash, Neon), check the installed docs/types in node_modules, and follow them if they differ from the plan. Don't add anything the plan doesn't ask for. Stop at the end of the task and summarise.

Suggested pauses between tasks:

| After | Check yourself |
|---|---|
| Task 1 | Prod URL opens in a private window; `/api/health` works |
| Task 3 | `npm test` shows the 2,000-run invariant passing |
| Task 4 | Run the classifier eval and look at the failures yourself |
| Task 5 | Neon + Upstash appear in Vercel → Integrations; `vercel env pull` worked |
| Task 6 | Upload `fixtures/Glowleaf_Input_Template.xlsx` locally and get a 200 |
| Task 8 | `BASE_URL=<prod> npm run smoke` prints `SMOKE PASS` |

## 4. Tips for working with Claude Code on this

- Use `/clear` between tasks. `CLAUDE.md` and the plan carry the context, and a fresh session per task stays sharper.
- If Claude Code suggests Vercel Workflow, queues, Tailwind, an ORM or an animation library, say no. The plan deliberately avoids them.
- If a test about fees or output formats fails, fix the code, not the test.
- Commit after every task, so `git log` doubles as your progress record for the video.

## Message to your instructor (optional, but it de-risks part C)

> Hi, a quick question on the mid-term build test script. For the Glowleaf brief, will the script simulate creator replies by sending real emails to the app's address, or will it only test the upload, the outgoing emails and invalid files? I want to make sure my inbound handling matches how it'll be tested. Thanks!
