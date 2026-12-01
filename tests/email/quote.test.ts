import { describe, it, expect } from 'vitest';
import { stripQuoted } from '@/lib/email/quote';

describe('stripQuoted', () => {
  it('drops Gmail-style history', () => {
    expect(stripQuoted('Sounds good, 12k works.\n\nOn Tue, 1 Dec 2026 at 10:00, Glowleaf <a@b.com> wrote:\n> Hi Riya')).toBe('Sounds good, 12k works.');
  });
  it('drops a Gmail header that wraps onto two lines', () => {
    expect(stripQuoted('Yes, confirmed.\r\n\r\nOn Tue, 1 Dec 2026 at 10:00, Glowleaf Outreach <\r\noutreach@mail.glowleaf.in> wrote:\r\n> Hi')).toBe('Yes, confirmed.');
  });
  it('drops > lines and Outlook headers', () => {
    expect(stripQuoted('No thanks\n> old\n-----Original Message-----\nFrom: x')).toBe('No thanks');
  });
  it('keeps plain text', () => {
    expect(stripQuoted('  yes  ')).toBe('yes');
  });
  it('keeps a reply that merely starts with "On"', () => {
    expect(stripQuoted('On second thought, 12000 works.')).toBe('On second thought, 12000 works.');
  });
});
