import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ExcelJS from 'exceljs';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const createRun = vi.fn(async (..._a: unknown[]) => ({ runId: 'run123' }));
const startRun = vi.fn(async (..._a: unknown[]) => {});
const sendEmail = vi.fn(async (_m: { to: string; kind: string; subject: string; text: string }) => ({ delivered: true }));
const pending: Promise<unknown>[] = [];

vi.mock('next/server', () => ({ after: (cb: () => unknown) => pending.push(Promise.resolve().then(cb)) }));
vi.mock('@/lib/db', () => ({ createRun: (...a: unknown[]) => createRun(...a) }));
vi.mock('@/lib/apply', () => ({ startRun: (...a: unknown[]) => startRun(...a) }));
vi.mock('@/lib/email/send', () => ({ sendEmail: (m: Parameters<typeof sendEmail>[0]) => sendEmail(m) }));

import { POST } from '@/app/api/upload/route';

const C_HEAD = ['creator_id', 'name', 'email', 'niche', 'standard_fee', 'max_fee'];
const I_HEAD = ['invite_id', 'creator_id', 'campaign', 'deliverables', 'post_deadline', 'manager_email'];
const C1 = ['C001', 'Riya Kapoor', 'riya@creators.in', 'Skincare', 10000, 14000];
const I1 = ['INV-001', 'C001', 'Glow Serum Launch', '1 Reel and 2 Stories', '2026-12-15', 'manager@glowleaf.in'];

async function book(sheets: Record<string, unknown[][]>) {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) wb.addWorksheet(name).addRows(rows);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const multipart = (buf: Uint8Array, field = 'file', extra: Record<string, string> = {}) => {
  const fd = new FormData();
  fd.append(field, new File([new Uint8Array(buf)], 'roster.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  return new Request('https://app.test/api/upload', { method: 'POST', body: fd });
};
const raw = (body: BodyInit | null, type = 'application/octet-stream') =>
  new Request('https://app.test/api/upload', { method: 'POST', body, headers: { 'content-type': type } });
const call = async (req: Request) => {
  const res = await POST(req);
  await Promise.all(pending.splice(0));
  return { status: res.status, body: await res.json() };
};
const creatorEmails = new Set(['riya@creators.in', 'sam@creators.in']);

beforeEach(() => {
  createRun.mockClear();
  startRun.mockClear();
  sendEmail.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('POST /api/upload', () => {
  it.each(['file', 'roster', 'anything'])('valid roster under field "%s" → 200, run started once', async (field) => {
    const { status, body } = await call(multipart(await book({ Creators: [C_HEAD, C1], Invitations: [I_HEAD, I1] }), field));
    expect(status).toBe(200);
    expect(body).toEqual({
      ok: true,
      run_id: 'run123',
      status_url: '/runs/run123',
      invitations: [{ invite_id: 'INV-001', creator_id: 'C001', offered_fee: 10000 }],
    });
    expect(startRun).toHaveBeenCalledTimes(1);
    expect(startRun).toHaveBeenCalledWith('run123');
    expect(createRun).toHaveBeenCalledWith(expect.anything(), { fast: false });
  });
  it('accepts the official template file unchanged', async () => {
    const file = readFileSync(path.resolve(__dirname, '../../fixtures/Glowleaf_Input_Template.xlsx'));
    const { status, body } = await call(multipart(file));
    expect(status).toBe(200);
    expect(body.invitations).toEqual([{ invite_id: 'INV-001', creator_id: 'C001', offered_fee: 10000 }]);
  });
  it('accepts a raw .xlsx body, and fast=1 from the form or query', async () => {
    const buf = await book({ Creators: [C_HEAD, C1], Invitations: [I_HEAD, I1] });
    expect((await call(raw(buf))).status).toBe(200);
    await call(multipart(buf, 'file', { fast: '1' }));
    await call(new Request('https://app.test/api/upload?fast=1', { method: 'POST', body: buf }));
    expect(createRun.mock.calls.map((c) => (c[1] as { fast: boolean }).fast)).toEqual([false, true, true]);
  });
  it.each([
    ['missing Creators sheet', { Invitations: [I_HEAD, I1] }, 'MISSING_SHEET'],
    ['missing Invitations sheet', { Creators: [C_HEAD, C1] }, 'MISSING_SHEET'],
    ['unknown creator', { Creators: [C_HEAD, C1], Invitations: [I_HEAD, ['INV-001', 'C999', ...I1.slice(2)]] }, 'UNKNOWN_CREATOR'],
    ['creator with no email', { Creators: [C_HEAD, ['C001', 'Riya', '', 'S', 10000, 14000]], Invitations: [I_HEAD, I1] }, 'MISSING_EMAIL'],
    ['invitation with no manager email', { Creators: [C_HEAD, C1], Invitations: [I_HEAD, [...I1.slice(0, 5), '']] }, 'MISSING_MANAGER_EMAIL'],
  ])('%s → 400, nothing started, no email to any creator', async (_n, sheets, code) => {
    const { status, body } = await call(multipart(await book(sheets as Record<string, unknown[][]>)));
    expect(status).toBe(400);
    expect(body.ok).toBe(false);
    expect(body.errors.map((e: { code: string }) => e.code)).toContain(code);
    expect(body.errors.every((e: { message: string }) => e.message.length > 0)).toBe(true);
    expect(startRun).not.toHaveBeenCalled();
    expect(createRun).not.toHaveBeenCalled();
    expect(sendEmail.mock.calls.some((c) => creatorEmails.has(c[0].to))).toBe(false);
  });
  it('tells the manager what is wrong when their address is readable', async () => {
    await call(multipart(await book({ Creators: [C_HEAD, ['C001', 'Riya', '', 'S', 10000, 14000]], Invitations: [I_HEAD, I1] })));
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0]).toMatchObject({ to: 'manager@glowleaf.in', kind: 'rejection' });
    expect(sendEmail.mock.calls[0][0].text).toContain('has no email');
  });
  it('empty body → 400 NO_FILE', async () => {
    const { status, body } = await call(raw(null));
    expect(status).toBe(400);
    expect(body.errors[0].code).toBe('NO_FILE');
  });
  it('multipart with no file → 400 NO_FILE', async () => {
    const fd = new FormData();
    fd.append('note', 'hello');
    const { status, body } = await call(new Request('https://app.test/api/upload', { method: 'POST', body: fd }));
    expect(status).toBe(400);
    expect(body.errors[0].code).toBe('NO_FILE');
  });
  it('text bytes → 400 FILE_UNREADABLE', async () => {
    const { status, body } = await call(raw('hello, not a spreadsheet', 'text/plain'));
    expect(status).toBe(400);
    expect(body.errors.map((e: { code: string }) => e.code)).toEqual(['FILE_UNREADABLE']);
  });
  it('a file over 4 MB → 413', async () => {
    const { status, body } = await call(multipart(new Uint8Array(4 * 1024 * 1024 + 1)));
    expect(status).toBe(413);
    expect(body.errors[0].code).toBe('FILE_TOO_LARGE');
  });
  it('a database failure → 500 JSON, never a crash', async () => {
    createRun.mockRejectedValueOnce(new Error('db down'));
    const { status, body } = await call(multipart(await book({ Creators: [C_HEAD, C1], Invitations: [I_HEAD, I1] })));
    expect(status).toBe(500);
    expect(body).toMatchObject({ ok: false, errors: [{ code: 'INTERNAL' }] });
    expect(startRun).not.toHaveBeenCalled();
  });
});
