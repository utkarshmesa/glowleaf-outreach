// End-to-end check against a deployment.
//   BASE_URL=https://<prod> npm run smoke             full run (needs every /api/health config value true)
//   BASE_URL=https://<prod> SMOKE_QUICK=1 npm run smoke   invalid-file checks + one valid upload only
// Fixtures use example.com addresses, which the app never emails (only logs).
import { readFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const QUICK = process.env.SMOKE_QUICK === '1';
const MAX_FEE = 14000; // valid-five.xlsx: every creator is standard 10000 / max 14000

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const fail = (m: string): never => {
  console.error(`\nSMOKE FAIL: ${m}`);
  process.exit(1);
};
const ok = (m: string) => console.log(`  ok  ${m}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string, init?: RequestInit): Promise<{ status: number; body: Json }> {
  const r = await fetch(url, init);
  const text = await r.text();
  try {
    return { status: r.status, body: JSON.parse(text) };
  } catch {
    return fail(`${init?.method ?? 'GET'} ${url} → ${r.status}, not JSON: ${text.slice(0, 200)}`);
  }
}

const upload = (file: string, fast = false) => {
  const fd = new FormData();
  fd.append('file', new Blob([readFileSync(path.resolve(__dirname, '..', 'fixtures', file))]), file);
  if (fast) fd.append('fast', '1');
  return getJson(`${BASE}/api/upload`, { method: 'POST', body: fd });
};

const reply = async (run: string, invite_id: string, text: string) => {
  const r = await getJson(`${BASE}/api/runs/${run}/reply`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ invite_id, text }),
  });
  if (r.status !== 200) fail(`reply ${invite_id} → ${r.status} ${JSON.stringify(r.body)}`);
  ok(`${invite_id} replied "${text}" → ${r.body.status}`);
};

async function main() {
  console.log(`Smoke test against ${BASE}${QUICK ? ' (quick)' : ''}\n`);

  // 1. Health
  const health = (await getJson(`${BASE}/api/health`)).body;
  const missing = Object.entries(health.config ?? {}).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length && !QUICK) fail(`config incomplete: ${missing.join(', ')} false`);
  ok(`health: commit ${health.commit}${missing.length ? ` (incomplete: ${missing.join(', ')})` : ', all config true'}`);

  // 2. Invalid files: 400 with the right code, nothing started
  const invalid: [string, string][] = [
    ['missing-creators.xlsx', 'MISSING_SHEET'],
    ['missing-invitations.xlsx', 'MISSING_SHEET'],
    ['unknown-creator.xlsx', 'UNKNOWN_CREATOR'],
    ['creator-no-email.xlsx', 'MISSING_EMAIL'],
    ['invite-no-manager.xlsx', 'MISSING_MANAGER_EMAIL'],
    ['empty-sheets.xlsx', 'EMPTY_SHEET'],
    ['bad-fee.xlsx', 'INVALID_FEE'],
    ['max-below-standard.xlsx', 'MAX_BELOW_STANDARD'],
    ['duplicate-ids.xlsx', 'DUPLICATE_ID'],
    ['not-excel.xlsx', 'FILE_UNREADABLE'],
  ];
  for (const [f, code] of invalid) {
    const r = await upload(f);
    if (r.status !== 400 || r.body.ok !== false || !r.body.errors?.some((e: Json) => e.code === code) || r.body.run_id)
      fail(`${f} → ${r.status} ${JSON.stringify(r.body)}`);
    ok(`${f} → 400 ${code}`);
  }

  // 3. Messy but valid roster is accepted
  const messy = await upload('valid-messy.xlsx', true);
  if (messy.status !== 200 || !messy.body.run_id) fail(`valid-messy → ${messy.status} ${JSON.stringify(messy.body)}`);
  ok(`valid-messy.xlsx → 200, run ${messy.body.run_id}`);
  if (QUICK) {
    console.log('\nSMOKE PASS (quick: negotiation not exercised)');
    return;
  }

  // 4. Full negotiation in fast mode
  const { body } = await upload('valid-five.xlsx', true);
  const run: string = body.run_id;
  if (!run) fail(`valid-five upload failed: ${JSON.stringify(body)}`);
  if (body.invitations.some((i: Json) => i.offered_fee !== 10000)) fail('first offer is not the standard fee');
  ok(`valid-five.xlsx → run ${run}, offers at standard fee`);
  await sleep(5000); // let the offers go out
  await reply(run, 'INV-001', 'Yes, happy to do it!');
  await reply(run, 'INV-002', 'My rate is 20000'); // → counter at 14000
  await reply(run, 'INV-002', 'Still need 20000'); // → polite no, DECLINED
  await reply(run, 'INV-004', 'Yes but I need exclusivity for 3 months'); // → ESCALATED
  await reply(run, 'INV-005', '12k works for me'); // INV-003 stays silent → reminder → NO_RESPONSE

  console.log('  ..  waiting for timers (fast mode: about 4–8 minutes)');
  const until = Date.now() + 12 * 60_000;
  let v: Json;
  do {
    await sleep(10_000);
    v = (await getJson(`${BASE}/api/runs/${run}`)).body;
  } while (v.status !== 'complete' && Date.now() < until);
  if (v.status !== 'complete') fail(`run did not complete in fast mode: ${JSON.stringify(v.invitations?.map((i: Json) => [i.invite_id, i.status]))}`);

  const expected = 'INV-001 | CONFIRMED | 10000\nINV-002 | DECLINED | -\nINV-003 | NO_RESPONSE | -\nINV-004 | ESCALATED | -\nINV-005 | CONFIRMED | 12000';
  if (!v.summary_text?.startsWith(expected)) fail(`summary mismatch:\n${v.summary_text}\nexpected:\n${expected}`);
  ok('summary lines exact');

  const out: Json[] = v.messages.filter((m: Json) => m.direction === 'out' && m.kind !== 'error');
  if (!out.some((m) => m.subject === 'ESCALATION [INV-004]' || m.subject === '[INV-004] ESCALATION [INV-004]')) fail('no escalation email');
  ok('escalation email ESCALATION [INV-004]');
  const summaries = out.filter((m) => m.kind === 'summary');
  if (summaries.length !== 1 || summaries[0].subject !== 'Creator outreach summary') fail(`expected one "Creator outreach summary", got ${summaries.length}`);
  ok('exactly one "Creator outreach summary"');
  const creatorMail = out.filter((m) => !['summary', 'escalation', 'rejection'].includes(m.kind));
  const badSubject = creatorMail.find((m) => !/^\[INV-\d+\] /.test(m.subject ?? ''));
  if (badSubject) fail(`creator email subject without [invite_id]: ${badSubject.subject}`);
  ok(`all ${creatorMail.length} creator emails start with [INV-xxx]`);
  const overMax = out.flatMap((m) => [...((m.subject ?? '') + ' ' + (m.body ?? '')).matchAll(/INR (\d+)/g)].map((x) => Number(x[1]))).filter((n) => n > MAX_FEE);
  if (overMax.length) fail(`fee above max sent: ${overMax.join(', ')}`);
  ok('no fee above max in any email');
  const afterNoResponse = v.messages.filter((m: Json) => m.invite_id === 'INV-003' && m.direction === 'out').map((m: Json) => m.kind);
  if (afterNoResponse.join(',') !== 'offer,reminder') fail(`INV-003 should get exactly offer + 1 reminder, got ${afterNoResponse}`);
  ok('silent creator got exactly one reminder');

  console.log(`\nSMOKE PASS ${run}`);
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
