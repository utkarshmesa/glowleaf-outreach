import { describe, it, expect } from 'vitest';
import { automaticReason } from '@/lib/email/autoreply';

const person = { from: 'riya@creators.in', subject: 'Re: [INV-001] Paid collaboration with Glowleaf: Glow Serum Launch', headers: {} };

describe('automaticReason', () => {
  it('a normal reply is not automatic', () => {
    expect(automaticReason(person)).toBeNull();
    expect(automaticReason({ ...person, subject: 'Re: [INV-001] Our best offer: INR 14000' })).toBeNull();
    expect(automaticReason({ ...person, headers: { 'Auto-Submitted': 'no' } })).toBeNull();
    expect(automaticReason({ ...person, subject: 'Re: away from the 12k?' })).toBeNull();
  });
  it.each([
    [{ headers: { 'Auto-Submitted': 'auto-replied' } }],
    [{ headers: { 'X-Autoreply': 'yes' } }],
    [{ headers: { Precedence: 'auto_reply' } }],
    [{ headers: { Precedence: 'bulk' } }],
    [{ headers: { 'X-Failed-Recipients': 'riya@creators.in' } }],
    [{ from: 'MAILER-DAEMON@mx.google.com' }],
    [{ from: 'noreply@creators.in' }],
    [{ subject: 'Automatic reply: [INV-001] Paid collaboration with Glowleaf' }],
    [{ subject: 'Out of Office: Re: [INV-001] Our best offer' }],
    [{ subject: 'Re: [INV-001] Auto: I am travelling' }],
    [{ subject: 'Undeliverable: [INV-001] Paid collaboration with Glowleaf' }],
    [{ subject: 'Delivery Status Notification (Failure)' }],
  ])('%o is automatic', (over) => {
    expect(automaticReason({ ...person, ...over })).not.toBeNull();
  });
});
