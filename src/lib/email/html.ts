// HTML versions of the fixed email templates. Email-client safe: tables, inline styles, system fonts,
// no images, no scripts. Every dynamic value is escaped. The plain-text part (format.ts) stays the source
// of truth for exact strings; this only presents the same words.

const C = {
  ground: '#f2f5f2',
  surface: '#ffffff',
  ink: '#1b2421',
  muted: '#5d6763',
  rule: '#e3e7e5',
  leaf: '#2f6b4f',
  leafTint: '#e1efe7',
  amberTint: '#fdf1dc',
  amberInk: '#7a4f0e',
  rose: '#a62a58',
  roseTint: '#f9e0ea',
  stoneInk: '#4c5551',
  stoneTint: '#edf0ee',
};
const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const inrNice = (n: number) => `INR ${n.toLocaleString('en-IN')}`;

const p = (text: string, style = '') =>
  `<p style="margin:0 0 16px;font:16px/1.6 ${FONT};color:${C.ink};${style}">${esc(text).replace(/\n/g, '<br>')}</p>`;

type Tone = 'leaf' | 'amber' | 'rose' | 'stone';
const TONE: Record<Tone, [string, string]> = {
  leaf: [C.leafTint, C.leaf],
  amber: [C.amberTint, C.amberInk],
  rose: [C.roseTint, C.rose],
  stone: [C.stoneTint, C.stoneInk],
};

/** A "Label: value" ledger: the offer's facts set as a table, the fee row large. */
function ledger(rows: [string, string][]) {
  const tr = rows
    .map(([k, v], idx) => {
      const isFee = /fee/i.test(k);
      const border = idx < rows.length - 1 ? `border-bottom:1px solid ${C.rule};` : '';
      return `<tr>
  <td style="padding:12px 0;${border}font:14px/1.4 ${FONT};color:${C.muted};width:42%;">${esc(k)}</td>
  <td style="padding:12px 0;${border}font:${isFee ? '700 22px' : '600 16px'}/1.3 ${FONT};color:${isFee ? C.leaf : C.ink};text-align:right;">${esc(v)}</td>
</tr>`;
    })
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border-collapse:collapse;">${tr}</table>`;
}

/** Splits a template body into paragraphs and "Label: value" rows, in order. */
function body(text: string) {
  const out: string[] = [];
  for (const block of text.split('\n\n')) {
    const lines = block.split('\n');
    const kv = lines.map((l) => l.match(/^(Deliverables|Posting deadline|Fee): (.+)$/));
    if (kv.every(Boolean)) out.push(ledger(kv.map((m) => [m![1], m![1] === 'Fee' ? niceFee(m![2]) : m![2]])));
    else out.push(p(block));
  }
  return out.join('');
}
const niceFee = (s: string) => s.replace(/INR (\d+)/, (_, n) => inrNice(Number(n)));

export function layout(o: {
  preheader: string;
  tag?: { text: string; tone: Tone };
  banner?: { text: string; tone: Tone };
  headline: string;
  content: string;
  foot: string;
}) {
  const tag = o.tag
    ? `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${TONE[o.tag.tone][0]};color:${TONE[o.tag.tone][1]};font:700 13px/1.4 ${FONT};">${esc(o.tag.text)}</span>`
    : '';
  const banner = o.banner
    ? `<tr><td style="background:${TONE[o.banner.tone][1]};padding:10px 32px;font:700 14px/1.4 ${FONT};color:#ffffff;">${esc(o.banner.text)}</td></tr>`
    : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(o.headline)}</title></head>
<body style="margin:0;padding:0;background:${C.ground};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.ground};"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
<tr><td style="padding:0 4px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td style="font:800 20px/1 ${FONT};color:${C.ink};letter-spacing:-0.02em;"><span style="display:inline-block;width:14px;height:14px;background:${C.leaf};border-radius:0 7px 0 7px;margin-right:8px;vertical-align:-1px;"></span>Glowleaf</td>
    <td align="right">${tag}</td>
  </tr></table>
</td></tr>
<tr><td style="background:${C.surface};border-radius:8px;overflow:hidden;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
  ${banner}
  <tr><td style="padding:32px 32px 12px;">
    <h1 style="margin:0 0 24px;font:800 30px/1.1 ${FONT};letter-spacing:-0.03em;color:${C.ink};">${esc(o.headline)}</h1>
    ${o.content}
  </td></tr>
  </table>
</td></tr>
<tr><td style="padding:20px 8px 0;font:13px/1.6 ${FONT};color:${C.muted};">${o.foot}</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

export const creatorHtml = (o: { inviteId: string; headline: string; preheader: string; body: string; replyHint: boolean }) =>
  layout({
    preheader: o.preheader,
    tag: { text: o.inviteId, tone: 'leaf' },
    headline: o.headline,
    content:
      body(o.body) +
      (o.replyHint
        ? `<p style="margin:8px 0 20px;padding:14px 16px;border-radius:8px;background:${C.ground};font:600 15px/1.5 ${FONT};color:${C.ink};">Just reply to this email. A short line is enough.</p>`
        : ''),
    foot: `If you'd rather not hear from us about future campaigns, just reply "stop" and we won't email you again.`,
  });

export const STATUS_TONE: Record<string, Tone> = { CONFIRMED: 'leaf', DECLINED: 'stone', NO_RESPONSE: 'stone', ESCALATED: 'rose' };

/** Each summary line is kept whole as one text run, so text extraction returns it exactly. */
export function summaryHtml(lines: string[], counts: string) {
  const rows = lines
    .map((line) => {
      const status = line.split(' | ')[1] ?? '';
      const colour = TONE[STATUS_TONE[status] ?? 'stone'][1];
      return `<tr><td style="padding:12px 0;border-bottom:1px solid ${C.rule};font:600 17px/1.4 ${FONT};color:${C.ink};font-variant-numeric:tabular-nums;"><span style="display:inline-block;width:10px;height:10px;border-radius:5px;background:${colour};margin-right:12px;vertical-align:1px;"></span>${esc(line)}</td></tr>`;
    })
    .join('');
  return layout({
    preheader: counts,
    tag: { text: 'Summary', tone: 'leaf' },
    headline: 'Every invitation has settled',
    content: `${p(counts, `color:${C.muted};`)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-collapse:collapse;">${rows}</table>`,
    foot: 'Glowleaf outreach system. No fee above the approved maximum was offered or confirmed.',
  });
}

export function escalationHtml(o: { inviteId: string; name: string; detail: string; asked: string; campaign: string; quote: string }) {
  return layout({
    preheader: `${o.name} asked for ${o.asked}. This needs your decision.`,
    tag: { text: o.inviteId, tone: 'rose' },
    banner: { text: 'Needs your decision', tone: 'rose' },
    headline: `${o.name} asked for ${o.asked}`,
    content:
      p(o.detail, `color:${C.muted};font-size:14px;`) +
      p(`The ${o.campaign} brief doesn't cover this. Nothing has been agreed or refused.`) +
      `<p style="margin:0 0 8px;font:600 13px/1.4 ${FONT};color:${C.muted};">Their message</p>` +
      `<blockquote style="margin:0 0 20px;padding:14px 18px;border-left:4px solid ${C.rose};background:${C.roseTint};font:16px/1.6 ${FONT};color:${C.ink};">${esc(o.quote).replace(/\n/g, '<br>')}</blockquote>`,
    foot: 'Reply to the creator directly, or upload a new roster once you have decided.',
  });
}

export function rejectionHtml(messages: string[]) {
  return layout({
    preheader: 'Your creator roster could not be processed. No emails were sent to creators.',
    banner: { text: 'Nothing was sent to creators', tone: 'rose' },
    headline: 'Your roster needs a fix',
    content:
      p('Your creator roster could not be processed, and no emails were sent to creators. Please fix the following and upload again:') +
      `<ul style="margin:0 0 20px;padding-left:20px;font:15px/1.6 ${FONT};color:${C.ink};">${messages.map((m) => `<li style="margin:0 0 6px;">${esc(m)}</li>`).join('')}</ul>`,
    foot: 'Glowleaf outreach system.',
  });
}
