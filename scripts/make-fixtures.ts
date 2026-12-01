// Regenerates test rosters in fixtures/. Usage: npm run fixtures
// All creator addresses use example.com, which the app never emails (it only logs).
import ExcelJS from 'exceljs';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(__dirname, '..', 'fixtures');
const C_HEAD = ['creator_id', 'name', 'email', 'niche', 'standard_fee', 'max_fee'];
const I_HEAD = ['invite_id', 'creator_id', 'campaign', 'deliverables', 'post_deadline', 'manager_email'];
const MANAGER = 'manager@example.com';
const CAMPAIGN = 'Glow Serum Launch';
const DELIVERABLES = '1 Reel and 2 Stories';
const DEADLINE = '2026-12-15';

type Rows = unknown[][];
const NAMES = ['Riya Kapoor', 'Arjun Mehta', 'Sana Shaikh', 'Kabir Rao', 'Meera Iyer'];
const creator = (n: number, over: Partial<Record<string, unknown>> = {}) => {
  const base = {
    creator_id: `C00${n}`,
    name: NAMES[n - 1],
    email: `${NAMES[n - 1].toLowerCase().replace(' ', '.')}@example.com`,
    niche: 'Skincare',
    standard_fee: 10000,
    max_fee: 14000,
    ...over,
  };
  return C_HEAD.map((h) => base[h as keyof typeof base]);
};
const invite = (n: number, over: Partial<Record<string, unknown>> = {}) => {
  const base = { invite_id: `INV-00${n}`, creator_id: `C00${n}`, campaign: CAMPAIGN, deliverables: DELIVERABLES, post_deadline: DEADLINE, manager_email: MANAGER, ...over };
  return I_HEAD.map((h) => base[h as keyof typeof base]);
};

async function write(file: string, sheets: Record<string, Rows>) {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) wb.addWorksheet(name).addRows(rows);
  writeFileSync(path.join(OUT, file), Buffer.from(await wb.xlsx.writeBuffer()));
  console.log('wrote', file);
}

async function main() {
  // Valid
  await write('valid-template.xlsx', {
    Creators: [C_HEAD, ['C001', 'Riya Kapoor', 'riya.kapoor@example.com', 'Skincare', 10000, 14000]],
    Invitations: [I_HEAD, ['INV-001', 'C001', CAMPAIGN, DELIVERABLES, DEADLINE, MANAGER]],
  });
  await write('valid-five.xlsx', {
    Creators: [C_HEAD, ...[1, 2, 3, 4, 5].map((n) => creator(n))],
    Invitations: [I_HEAD, ...[1, 2, 3, 4, 5].map((n) => invite(n))],
  });

  // Messy but valid: UPPERCASE headers with spaces, sheet-name spaces, blank rows,
  // hyperlink email cells, a real Date deadline, fees written as text.
  {
    const wb = new ExcelJS.Workbook();
    const c = wb.addWorksheet(' creators ');
    c.addRow(C_HEAD.map((h) => ` ${h.toUpperCase()} `));
    c.addRow(['C001', 'Riya Kapoor', { text: 'riya.kapoor@example.com', hyperlink: 'mailto:riya.kapoor@example.com' }, 'Skincare', '10,000', '₹14,000']);
    c.addRow([]);
    c.addRow(['C002', 'Arjun Mehta', 'arjun.mehta@example.com ', 'Beauty', 'INR 8000', '9,500']);
    const i = wb.addWorksheet('INVITATIONS');
    i.addRow(I_HEAD.map((h) => h.toUpperCase()));
    i.addRow(['INV-001', 'C001', CAMPAIGN, DELIVERABLES, new Date(Date.UTC(2026, 11, 15)), MANAGER]);
    i.addRow([null, null]);
    i.addRow(['INV-002', 'C002', CAMPAIGN, '1 Reel', new Date(Date.UTC(2026, 11, 20)), { text: MANAGER, hyperlink: `mailto:${MANAGER}` }]);
    writeFileSync(path.join(OUT, 'valid-messy.xlsx'), Buffer.from(await wb.xlsx.writeBuffer()));
    console.log('wrote valid-messy.xlsx');
  }

  // Invalid: one problem each
  await write('missing-creators.xlsx', { Invitations: [I_HEAD, invite(1)] });
  await write('missing-invitations.xlsx', { Creators: [C_HEAD, creator(1)] });
  await write('unknown-creator.xlsx', { Creators: [C_HEAD, creator(1)], Invitations: [I_HEAD, invite(1), invite(2, { creator_id: 'C999' })] });
  await write('creator-no-email.xlsx', { Creators: [C_HEAD, creator(1), creator(2, { email: '' })], Invitations: [I_HEAD, invite(1), invite(2)] });
  await write('invite-no-manager.xlsx', { Creators: [C_HEAD, creator(1)], Invitations: [I_HEAD, invite(1, { manager_email: '' })] });
  await write('empty-sheets.xlsx', { Creators: [C_HEAD], Invitations: [I_HEAD] });
  await write('bad-fee.xlsx', { Creators: [C_HEAD, creator(1, { standard_fee: 'ten thousand' })], Invitations: [I_HEAD, invite(1)] });
  await write('max-below-standard.xlsx', { Creators: [C_HEAD, creator(1, { standard_fee: 15000, max_fee: 9000 })], Invitations: [I_HEAD, invite(1)] });
  await write('duplicate-ids.xlsx', { Creators: [C_HEAD, creator(1), creator(1)], Invitations: [I_HEAD, invite(1), invite(1)] });
  writeFileSync(path.join(OUT, 'not-excel.xlsx'), 'This is plain text pretending to be a spreadsheet.\n');
  console.log('wrote not-excel.xlsx');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
