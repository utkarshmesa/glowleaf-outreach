import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseRoster } from '@/lib/roster/parse';

const load = (f: string) => {
  const b = readFileSync(path.resolve(__dirname, '../fixtures', f));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

describe('fixtures/ (used by the smoke test and the demo)', () => {
  it.each([
    ['Glowleaf_Input_Template.xlsx', 1],
    ['valid-template.xlsx', 1],
    ['valid-five.xlsx', 5],
    ['valid-messy.xlsx', 2],
  ])('%s is valid with %i invitations', async (f, n) => {
    const r = await parseRoster(load(f));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.roster.invitations).toHaveLength(n);
  });

  it('valid-messy normalises hyperlinks, text fees and Date deadlines', async () => {
    const r = await parseRoster(load('valid-messy.xlsx'));
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.roster.creators).toMatchObject([
      { creator_id: 'C001', email: 'riya.kapoor@example.com', standard_fee: 10000, max_fee: 14000 },
      { creator_id: 'C002', email: 'arjun.mehta@example.com', standard_fee: 8000, max_fee: 9500 },
    ]);
    expect(r.roster.invitations.map((i) => [i.post_deadline, i.manager_email])).toEqual([
      ['2026-12-15', 'manager@example.com'],
      ['2026-12-20', 'manager@example.com'],
    ]);
  });

  it.each([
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
  ])('%s is rejected with %s', async (f, code) => {
    const r = await parseRoster(load(f));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code)).toContain(code);
  });
});
