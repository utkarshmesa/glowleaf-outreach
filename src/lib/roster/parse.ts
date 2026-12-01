import ExcelJS from 'exceljs';
import type { Creator, Invitation, Roster, ValidationError } from '@/lib/types';

export type ParseResult =
  | { ok: true; roster: Roster }
  | { ok: false; errors: ValidationError[]; managerEmails: string[] };

type SheetName = 'Creators' | 'Invitations';
type Row = { row: number; data: Record<string, string> };

const C_COLS = ['creator_id', 'name', 'email', 'niche', 'standard_fee', 'max_fee'] as const;
const I_COLS = ['invite_id', 'creator_id', 'campaign', 'deliverables', 'post_deadline', 'manager_email'] as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const unreadable = (): ParseResult => ({
  ok: false,
  managerEmails: [],
  errors: [{ code: 'FILE_UNREADABLE', message: 'The file is not a readable .xlsx workbook.' }],
});

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('text' in v && typeof v.text === 'string') return v.text.trim(); // hyperlink
    if ('richText' in v) return v.richText.map((t) => t.text).join('').trim();
    if ('result' in v) return cellText(v.result as ExcelJS.CellValue); // formula
    return '';
  }
  return String(v).trim();
}

export function parseFee(s: string): number {
  if (s === '') return NaN;
  const n = Number(s.replace(/inr|rs\.?|₹|,|\s/gi, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : NaN;
}

function readSheet(ws: ExcelJS.Worksheet, cols: readonly string[], sheet: SheetName, errors: ValidationError[]): Row[] | null {
  const header = (ws.getRow(1).values as ExcelJS.CellValue[]).map((v) => cellText(v).toLowerCase());
  const idx: Record<string, number> = {};
  for (const c of cols) {
    const i = header.indexOf(c);
    if (i === -1) errors.push({ code: 'MISSING_COLUMN', sheet, field: c, message: `Sheet "${sheet}" is missing the column "${c}".` });
    else idx[c] = i;
  }
  if (Object.keys(idx).length !== cols.length) return null;
  const rows: Row[] = [];
  ws.eachRow((r, n) => {
    if (n === 1) return;
    const data: Record<string, string> = {};
    for (const c of cols) data[c] = cellText(r.getCell(idx[c]).value);
    if (Object.values(data).some((x) => x !== '')) rows.push({ row: n, data });
  });
  if (rows.length === 0) errors.push({ code: 'EMPTY_SHEET', sheet, message: `Sheet "${sheet}" has no rows.` });
  return rows;
}

const findSheet = (wb: ExcelJS.Workbook, name: string) =>
  wb.worksheets.find((w) => w.name.trim().toLowerCase() === name.toLowerCase());

/** Never throws: any unexpected failure is reported as FILE_UNREADABLE. */
export async function parseRoster(buf: ArrayBuffer): Promise<ParseResult> {
  try {
    return await parse(buf);
  } catch {
    return unreadable();
  }
}

async function parse(buf: ArrayBuffer): Promise<ParseResult> {
  const wb = new ExcelJS.Workbook();
  try {
    // ExcelJS types load() as taking a Node Buffer.
    await wb.xlsx.load(Buffer.from(buf) as unknown as Parameters<typeof wb.xlsx.load>[0]);
  } catch {
    return unreadable();
  }

  const errors: ValidationError[] = [];
  const cWs = findSheet(wb, 'Creators');
  const iWs = findSheet(wb, 'Invitations');
  if (!cWs) errors.push({ code: 'MISSING_SHEET', sheet: 'Creators', message: 'The workbook has no "Creators" sheet.' });
  if (!iWs) errors.push({ code: 'MISSING_SHEET', sheet: 'Invitations', message: 'The workbook has no "Invitations" sheet.' });
  const cRows = cWs ? readSheet(cWs, C_COLS, 'Creators', errors) : null;
  const iRows = iWs ? readSheet(iWs, I_COLS, 'Invitations', errors) : null;
  const managerEmails = [...new Set((iRows ?? []).map((r) => r.data.manager_email).filter((e) => EMAIL.test(e)))];

  const creators: Creator[] = [];
  const seenC = new Set<string>();
  for (const { row, data } of cRows ?? []) {
    const at = { sheet: 'Creators' as const, row };
    if (!data.creator_id) {
      errors.push({ ...at, code: 'MISSING_ID', field: 'creator_id', message: `Creators row ${row}: creator_id is empty.` });
      continue;
    }
    if (seenC.has(data.creator_id)) errors.push({ ...at, code: 'DUPLICATE_ID', field: 'creator_id', message: `Creators row ${row}: creator_id ${data.creator_id} appears more than once.` });
    seenC.add(data.creator_id);
    if (!data.email) errors.push({ ...at, code: 'MISSING_EMAIL', field: 'email', message: `Creator ${data.creator_id} (row ${row}) has no email.` });
    else if (!EMAIL.test(data.email)) errors.push({ ...at, code: 'INVALID_EMAIL', field: 'email', message: `Creator ${data.creator_id} (row ${row}) has an invalid email "${data.email}".` });
    const std = parseFee(data.standard_fee);
    const max = parseFee(data.max_fee);
    if (Number.isNaN(std)) errors.push({ ...at, code: 'INVALID_FEE', field: 'standard_fee', message: `Creator ${data.creator_id}: standard_fee "${data.standard_fee}" is not a valid amount.` });
    if (Number.isNaN(max)) errors.push({ ...at, code: 'INVALID_FEE', field: 'max_fee', message: `Creator ${data.creator_id}: max_fee "${data.max_fee}" is not a valid amount.` });
    if (!Number.isNaN(std) && !Number.isNaN(max) && max < std) errors.push({ ...at, code: 'MAX_BELOW_STANDARD', message: `Creator ${data.creator_id}: max_fee (${max}) is lower than standard_fee (${std}).` });
    creators.push({ creator_id: data.creator_id, name: data.name, email: data.email.toLowerCase(), niche: data.niche, standard_fee: std, max_fee: max });
  }

  const invitations: Invitation[] = [];
  const seenI = new Set<string>();
  for (const { row, data } of iRows ?? []) {
    const at = { sheet: 'Invitations' as const, row };
    if (!data.invite_id) {
      errors.push({ ...at, code: 'MISSING_ID', field: 'invite_id', message: `Invitations row ${row}: invite_id is empty.` });
      continue;
    }
    if (seenI.has(data.invite_id)) errors.push({ ...at, code: 'DUPLICATE_ID', field: 'invite_id', message: `Invitations row ${row}: invite_id ${data.invite_id} appears more than once.` });
    seenI.add(data.invite_id);
    if (!data.creator_id || (cRows && !seenC.has(data.creator_id))) errors.push({ ...at, code: 'UNKNOWN_CREATOR', field: 'creator_id', message: `Invitation ${data.invite_id} refers to creator "${data.creator_id}", who is not on the Creators sheet.` });
    if (!data.manager_email) errors.push({ ...at, code: 'MISSING_MANAGER_EMAIL', field: 'manager_email', message: `Invitation ${data.invite_id} has no manager email.` });
    else if (!EMAIL.test(data.manager_email)) errors.push({ ...at, code: 'INVALID_EMAIL', field: 'manager_email', message: `Invitation ${data.invite_id} has an invalid manager email "${data.manager_email}".` });
    for (const f of ['campaign', 'deliverables', 'post_deadline'] as const)
      if (!data[f]) errors.push({ ...at, code: 'MISSING_FIELD', field: f, message: `Invitation ${data.invite_id} has no ${f}.` });
    invitations.push(data as unknown as Invitation);
  }

  if (errors.length) return { ok: false, errors, managerEmails };
  return { ok: true, roster: { creators, invitations } };
}
