import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { parseRoster, type ParseResult } from '@/lib/roster/parse';

const C_HEAD = ['creator_id', 'name', 'email', 'niche', 'standard_fee', 'max_fee'];
const I_HEAD = ['invite_id', 'creator_id', 'campaign', 'deliverables', 'post_deadline', 'manager_email'];
const C1 = ['C001', 'Riya Kapoor', 'riya.kapoor@example.com', 'Skincare', 10000, 14000];
const I1 = ['INV-001', 'C001', 'Glow Serum Launch', '1 Reel and 2 Stories', '2026-12-15', 'manager@example.com'];

async function book(sheets: Record<string, unknown[][]>) {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) wb.addWorksheet(name).addRows(rows);
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
const codes = (r: ParseResult) => (r.ok ? [] : r.errors.map((e) => e.code));

describe('parseRoster', () => {
  it('accepts the official template file unchanged', async () => {
    const file = readFileSync(path.resolve(__dirname, '../../fixtures/Glowleaf_Input_Template.xlsx'));
    const r = await parseRoster(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
    expect(r).toEqual({
      ok: true,
      roster: {
        creators: [{ creator_id: 'C001', name: 'Riya Kapoor', email: 'riya.kapoor@example.com', niche: 'Skincare', standard_fee: 10000, max_fee: 14000 }],
        invitations: [{ invite_id: 'INV-001', creator_id: 'C001', campaign: 'Glow Serum Launch', deliverables: '1 Reel and 2 Stories', post_deadline: '2026-12-15', manager_email: 'manager@example.com' }],
      },
    });
  });
  it('parses the official template shape', async () => {
    const r = await parseRoster(await book({ Creators: [C_HEAD, C1], Invitations: [I_HEAD, I1] }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.roster.creators[0]).toMatchObject({ creator_id: 'C001', standard_fee: 10000, max_fee: 14000 });
      expect(r.roster.invitations[0].post_deadline).toBe('2026-12-15');
    }
  });
  it('reads a real Excel date cell as YYYY-MM-DD', async () => {
    const r = await parseRoster(await book({ Creators: [C_HEAD, C1], Invitations: [I_HEAD, [...I1.slice(0, 4), new Date(Date.UTC(2026, 11, 15)), I1[5]]] }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.roster.invitations[0].post_deadline).toBe('2026-12-15');
  });
  it('accepts fees written as text with commas or currency', async () => {
    const r = await parseRoster(await book({ Creators: [C_HEAD, ['C001', 'R', 'r@x.com', 'S', '10,000', '₹14,000']], Invitations: [I_HEAD, I1] }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.roster.creators[0]).toMatchObject({ standard_fee: 10000, max_fee: 14000 });
  });
  it('tolerates sheet-name and header case/whitespace', async () => {
    const r = await parseRoster(await book({ ' creators ': [C_HEAD.map((h) => h.toUpperCase()), C1], INVITATIONS: [I_HEAD, I1] }));
    expect(r.ok).toBe(true);
  });
  it('ignores fully blank rows', async () => {
    const r = await parseRoster(await book({ Creators: [C_HEAD, C1, []], Invitations: [I_HEAD, I1, [null, null]] }));
    expect(r.ok).toBe(true);
  });
  it('rejects non-xlsx bytes', async () => {
    expect(codes(await parseRoster(new TextEncoder().encode('hello').buffer as ArrayBuffer))).toEqual(['FILE_UNREADABLE']);
  });
  it('rejects an empty upload', async () => {
    expect(codes(await parseRoster(new ArrayBuffer(0)))).toEqual(['FILE_UNREADABLE']);
  });
  it('rejects missing Creators sheet', async () => {
    expect(codes(await parseRoster(await book({ Invitations: [I_HEAD, I1] })))).toContain('MISSING_SHEET');
  });
  it('rejects missing Invitations sheet', async () => {
    expect(codes(await parseRoster(await book({ Creators: [C_HEAD, C1] })))).toContain('MISSING_SHEET');
  });
  it('rejects missing columns', async () => {
    expect(codes(await parseRoster(await book({ Creators: [C_HEAD.slice(0, 5), C1.slice(0, 5)], Invitations: [I_HEAD, I1] })))).toContain('MISSING_COLUMN');
  });
  it('rejects empty sheets', async () => {
    expect(codes(await parseRoster(await book({ Creators: [C_HEAD], Invitations: [I_HEAD] })))).toContain('EMPTY_SHEET');
  });
  it('rejects invitation for unknown creator', async () => {
    expect(codes(await parseRoster(await book({ Creators: [C_HEAD, C1], Invitations: [I_HEAD, ['INV-001', 'C999', ...I1.slice(2)]] })))).toContain('UNKNOWN_CREATOR');
  });
  it('rejects creator with no email', async () => {
    expect(codes(await parseRoster(await book({ Creators: [C_HEAD, ['C001', 'Riya', '', 'Skincare', 10000, 14000]], Invitations: [I_HEAD, I1] })))).toContain('MISSING_EMAIL');
  });
  it('rejects malformed creator email', async () => {
    expect(codes(await parseRoster(await book({ Creators: [C_HEAD, ['C001', 'Riya', 'riya@', 'Skincare', 10000, 14000]], Invitations: [I_HEAD, I1] })))).toContain('INVALID_EMAIL');
  });
  it('rejects invitation with no manager email', async () => {
    expect(codes(await parseRoster(await book({ Creators: [C_HEAD, C1], Invitations: [I_HEAD, [...I1.slice(0, 5), '']] })))).toContain('MISSING_MANAGER_EMAIL');
  });
  it('rejects bad fees and max below standard', async () => {
    const r = await parseRoster(await book({ Creators: [C_HEAD, ['C001', 'R', 'r@x.com', 'S', 'ten', 14000], ['C002', 'S', 's@x.com', 'S', 15000, 9000]], Invitations: [I_HEAD, I1] }));
    expect(codes(r)).toEqual(expect.arrayContaining(['INVALID_FEE', 'MAX_BELOW_STANDARD']));
  });
  it('rejects duplicate ids', async () => {
    expect(codes(await parseRoster(await book({ Creators: [C_HEAD, C1, C1], Invitations: [I_HEAD, I1, I1] })))).toContain('DUPLICATE_ID');
  });
  it('collects valid manager emails even when invalid', async () => {
    const r = await parseRoster(await book({ Creators: [C_HEAD], Invitations: [I_HEAD, I1] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.managerEmails).toEqual(['manager@example.com']);
  });
  it('gives every error a human-readable message', async () => {
    const r = await parseRoster(await book({ Creators: [C_HEAD, ['C001', 'R', 'bad', 'S', 'x', 'y']], Invitations: [I_HEAD, ['INV-001', 'C9', '', '', '', '']] }));
    expect(r.ok).toBe(false);
    if (!r.ok) for (const e of r.errors) expect(e.message.length).toBeGreaterThan(10);
  });
});
