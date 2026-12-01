import { describe, it, expect, afterEach, vi } from 'vitest';
import { creatorEmail, escalationEmail, summaryLines, summaryEmail, rejectionEmail, extractInviteId } from '@/lib/email/format';

const creator = { creator_id: 'C001', name: 'Riya Kapoor', email: 'r@x.com', niche: 'Skincare', standard_fee: 10000, max_fee: 14000 };
const invitation = { invite_id: 'INV-001', creator_id: 'C001', campaign: 'Glow Serum Launch', deliverables: '1 Reel and 2 Stories', post_deadline: '2026-12-15', manager_email: 'm@x.com' };
const ALL = ['offer', 'agree_pending', 'counter_max', 'final_no', 'confirmed', 'decline_ack', 'clarify', 'reminder', 'escalation_holding', 'unclear_close'] as const;
const NO_FEE = ['final_no', 'decline_ack', 'escalation_holding', 'unclear_close'] as const;

afterEach(() => vi.unstubAllEnvs());

describe('format', () => {
  it('every creator subject starts with [invite_id]', () => {
    for (const t of ALL) expect(creatorEmail(t, { invitation, creator, fee: 12000 }).subject.startsWith('[INV-001] ')).toBe(true);
  });
  it('templates sent without a fee never print "undefined"', () => {
    for (const t of NO_FEE) {
      const e = creatorEmail(t, { invitation, creator });
      expect(e.subject + e.text).not.toContain('undefined');
    }
  });
  it('offer states fee, deliverables, deadline', () => {
    const { text } = creatorEmail('offer', { invitation, creator, fee: 10000 });
    for (const s of ['INR 10000', '1 Reel and 2 Stories', '2026-12-15']) expect(text).toContain(s);
  });
  it('clarify quotes the fee passed in, not the standard fee', () => {
    expect(creatorEmail('clarify', { invitation, creator, fee: 14000 }).text).toContain('INR 14000');
  });
  it('every creator email tells them how to opt out', () => {
    for (const t of ALL) expect(creatorEmail(t, { invitation, creator, fee: 12000 }).text).toContain('"stop"');
  });
  it('escalation subject matches brief', () => {
    expect(escalationEmail(invitation, creator, ['exclusivity'], 'need exclusivity').subject).toBe('ESCALATION [INV-001]');
  });
  it('escalation subject can be prefixed by env (D2)', () => {
    vi.stubEnv('ESCALATION_SUBJECT_STYLE', 'prefixed');
    expect(escalationEmail(invitation, creator, ['exclusivity'], 'x').subject).toBe('[INV-001] ESCALATION [INV-001]');
  });
  it('escalation body names the creator, the request and their words', () => {
    const { text } = escalationEmail(invitation, creator, ['exclusivity', 'usage_rights'], 'I need 3 months exclusivity');
    for (const s of ['Riya Kapoor', 'exclusivity', 'reuse', 'I need 3 months exclusivity']) expect(text).toContain(s);
  });
  it('summary lines are exact', () => {
    expect(
      summaryLines([
        { inviteId: 'INV-001', status: 'CONFIRMED', fee: 12000 },
        { inviteId: 'INV-002', status: 'DECLINED', fee: null },
        { inviteId: 'INV-003', status: 'NO_RESPONSE', fee: null },
        { inviteId: 'INV-004', status: 'ESCALATED', fee: null },
      ]),
    ).toBe('INV-001 | CONFIRMED | 12000\nINV-002 | DECLINED | -\nINV-003 | NO_RESPONSE | -\nINV-004 | ESCALATED | -');
  });
  it('summary shows "-" for any non-confirmed row even if a fee is set', () => {
    expect(summaryLines([{ inviteId: 'INV-002', status: 'DECLINED', fee: 9000 }])).toBe('INV-002 | DECLINED | -');
  });
  it('summary subject exact, lines lead the body', () => {
    const e = summaryEmail([{ inviteId: 'INV-001', status: 'CONFIRMED', fee: 12000 }]);
    expect(e.subject).toBe('Creator outreach summary');
    expect(e.text.startsWith('INV-001 | CONFIRMED | 12000')).toBe(true);
  });
  it('rejection email lists every error and says nothing was sent', () => {
    const e = rejectionEmail([
      { code: 'MISSING_SHEET', message: 'The workbook has no "Creators" sheet.' },
      { code: 'MISSING_EMAIL', message: 'Creator C002 (row 3) has no email.' },
    ]);
    expect(e.text).toContain('no emails were sent');
    expect(e.text).toContain('- The workbook has no "Creators" sheet.');
    expect(e.text).toContain('- Creator C002 (row 3) has no email.');
  });
  describe('html versions', () => {
    it('every creator email has html with its invite id, the opt-out line, and never the approved max', () => {
      for (const t of ALL) {
        const e = creatorEmail(t, { invitation, creator, fee: 12000 });
        expect(e.html).toContain('<!doctype html>');
        expect(e.html).toContain('INV-001');
        expect(e.html).toContain('just reply "stop"');
        expect(e.html).not.toMatch(/14,?000/); // max_fee stays private to the brand
        expect(e.html).not.toContain('undefined');
      }
    });
    it('the offer html sets the fee and the brief as a ledger', () => {
      const { html } = creatorEmail('offer', { invitation, creator, fee: 10000 });
      for (const s of ['INR 10,000 for 1 Reel and 2 Stories', 'Deliverables', '2026-12-15', 'Just reply to this email', 'INV-001, Glow Serum Launch']) expect(html).toContain(s);
    });
    it('summary html carries each exact line whole, in order', () => {
      const rows = [
        { inviteId: 'INV-001', status: 'CONFIRMED' as const, fee: 12000 },
        { inviteId: 'INV-002', status: 'DECLINED' as const, fee: null },
        { inviteId: 'INV-003', status: 'NO_RESPONSE' as const, fee: null },
        { inviteId: 'INV-004', status: 'ESCALATED' as const, fee: null },
      ];
      const { html, text } = summaryEmail(rows);
      expect(text.startsWith('INV-001 | CONFIRMED | 12000\nINV-002 | DECLINED | -')).toBe(true);
      const at = ['INV-001 | CONFIRMED | 12000', 'INV-002 | DECLINED | -', 'INV-003 | NO_RESPONSE | -', 'INV-004 | ESCALATED | -'].map((l) => html.indexOf(l));
      expect(at.every((i) => i > 0)).toBe(true);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      // each line's dot takes its status colour, lightened to read on the ink panel (CONFIRMED leaf, ESCALATED rose)
      expect(html).toMatch(/background:#8fd1a8;[^>]*><\/span>INV-001 \| CONFIRMED/);
      expect(html).toMatch(/background:#f08bb0;[^>]*><\/span>INV-004 \| ESCALATED/);
      expect(html).toContain('/email/serum-drop.png');
    });
    it('escapes the creator’s words in the escalation html', () => {
      const { html, text } = escalationEmail(invitation, creator, ['exclusivity'], '<script>alert(1)</script> & "more"');
      expect(html).not.toContain('<script>');
      expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;more&quot;');
      expect(html).toContain('Needs your decision');
      expect(text).toContain('<script>alert(1)</script>'); // the plain text stays the raw words
    });
    it('rejection html lists every error, escaped', () => {
      const { html } = rejectionEmail([{ code: 'X', message: 'Row 3 <b>bad</b>' }]);
      expect(html).toContain('Row 3 &lt;b&gt;bad&lt;/b&gt;');
      expect(html).toContain('Nothing was sent to creators');
    });
  });
  it('extracts invite id from reply subjects', () => {
    expect(extractInviteId('Re: [INV-001] Collaboration offer')).toBe('INV-001');
    expect(extractInviteId('RE: RE: [INV-12] x')).toBe('INV-12');
    expect(extractInviteId('Re: [EXTERNAL] [INV-003] Reminder')).toBe('INV-003');
    expect(extractInviteId('hello')).toBeNull();
  });
});
