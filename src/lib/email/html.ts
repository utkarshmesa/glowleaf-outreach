// HTML versions of the fixed email templates, in the site's dew world: dew ground, a paper card with the
// site's 18px corners, an expanded display headline and the amber serum drop (rendered from the site's own
// shader, public/email/serum-drop.png). Email-client safe: tables, inline styles, one hosted image with
// alt text, a web font with solid fallbacks, no scripts. Every dynamic value is escaped. The plain-text
// part (format.ts) stays the source of truth for exact strings; this only presents the same words.

const C = {
  ground: '#dce8e1', // the site's dew
  surface: '#f5f9f6', // paper
  raised: '#e6efe9',
  ink: '#102019',
  muted: '#4a5c53',
  rule: '#d3e0d8',
  leaf: '#2f6b4f',
  amber: '#e2a43b',
  amberDeep: '#b77612',
  rose: '#a62a58',
  roseTint: '#f6e3ea',
  stone: '#8a9a92',
  // the summary's ink panel needs lighter status colours to read on ink
  onInk: '#f5f9f6',
  onInkMuted: '#a9bab1',
  leafOnInk: '#8fd1a8',
  roseOnInk: '#f08bb0',
  stoneOnInk: '#8a9a92',
};
const BODY = "'Archivo', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
// Gmail and Outlook drop web fonts; the fallbacks keep the weight and the tight, wide feel
const DISPLAY = "'Archivo', 'Arial Black', 'Helvetica Neue', Helvetica, Arial, sans-serif";
const WIDE = 'font-stretch:125%;';

const SITE = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'glowleaf-outreach-seven.vercel.app'}`;
const DROP = `${SITE}/email/serum-drop.png`;

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const inrNice = (n: number) => `INR ${n.toLocaleString('en-IN')}`;

const p = (text: string, style = '') =>
  `<p style="margin:0 0 16px;font:16px/1.6 ${BODY};color:${C.ink};${style}">${esc(text).replace(/\n/g, '<br>')}</p>`;

/** The offer's facts as one raised plate: the brief on the left, the fee set large on the right. */
function offerPlate(rows: [string, string][]) {
  const fee = rows.find(([k]) => k === 'Fee');
  const facts = rows.filter(([k]) => k !== 'Fee');
  const factRows = facts
    .map(
      ([k, v]) => `<tr>
  <td style="padding:0 0 10px;font:13px/1.4 ${BODY};color:${C.muted};">${esc(k)}</td>
</tr><tr>
  <td style="padding:0 0 14px;font:600 16px/1.35 ${BODY};color:${C.ink};">${esc(v)}</td>
</tr>`,
    )
    .join('');
  const feeCell = fee
    ? `<td class="stack" valign="bottom" align="right" style="padding:22px 24px 22px 0;">
    <div style="font:13px/1.4 ${BODY};color:${C.muted};margin:0 0 6px;">${esc(fee[0])}</div>
    <div style="font:800 30px/1 ${DISPLAY};${WIDE}letter-spacing:-0.02em;color:${C.ink};white-space:nowrap;">${esc(fee[1])}</div>
    <div style="height:6px;width:100%;max-width:160px;background:${C.amber};border-radius:3px;margin:12px 0 0 auto;font-size:0;line-height:0;">&nbsp;</div>
  </td>`
    : '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 24px;background:${C.raised};border-radius:14px;border-collapse:separate;">
<tr>
  <td class="stack" valign="top" style="padding:22px 24px 8px;"><table role="presentation" cellpadding="0" cellspacing="0">${factRows}</table></td>
  ${feeCell}
</tr></table>`;
}

const replyHint = `<p style="margin:-6px 0 24px;padding:2px 0 2px 14px;border-left:4px solid ${C.amber};font:600 15px/1.5 ${BODY};color:${C.ink};">Just reply to this email. A short line is enough.</p>`;

/** Splits a template body into paragraphs and the "Label: value" brief, in order. The reply hint sits
 * right under the offer it answers (or at the end when the email carries no brief). */
function body(text: string, hint: boolean) {
  const out: string[] = [];
  let hinted = !hint;
  for (const block of text.split('\n\n')) {
    const lines = block.split('\n');
    const kv = lines.map((l) => l.match(/^(Deliverables|Posting deadline|Fee): (.+)$/));
    if (kv.every(Boolean)) {
      out.push(offerPlate(kv.map((m) => [m![1], m![1] === 'Fee' ? niceFee(m![2]) : m![2]])));
      if (!hinted) { out.push(replyHint); hinted = true; }
    } else out.push(p(block));
  }
  if (!hinted) out.push(replyHint);
  return out.join('');
}
const niceFee = (s: string) => s.replace(/INR (\d+)/, (_, n) => inrNice(Number(n)));

type Band = { text: string; tone: 'rose' | 'ink' };

export function layout(o: {
  preheader: string;
  /** small context line above the headline: the invitation and campaign a creator can quote back */
  context?: string;
  band?: Band;
  headline: string;
  content: string;
  foot: string;
}) {
  const band = o.band
    ? `<tr><td style="background:${o.band.tone === 'rose' ? C.rose : C.ink};padding:12px 32px;font:700 14px/1.4 ${BODY};color:#ffffff;border-radius:18px 18px 0 0;">${esc(o.band.text)}</td></tr>`
    : '';
  const context = o.context ? `<div style="margin:0 0 14px;font:600 13px/1.4 ${BODY};color:${C.muted};">${esc(o.context)}</div>` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>${esc(o.headline)}</title>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,400..800&amp;display=swap" rel="stylesheet">
<style>
  @media (max-width: 520px) {
    .card-pad { padding: 26px 22px 6px !important; }
    .stack { display: block !important; width: 100% !important; box-sizing: border-box; text-align: left !important; padding: 20px 22px 6px !important; }
    .stack + .stack { padding: 0 22px 22px !important; }
    .stack div { margin-left: 0 !important; }
    .drop { width: 64px !important; height: auto !important; }
    .h1 { font-size: 27px !important; }
  }
</style></head>
<body style="margin:0;padding:0;background:${C.ground};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.ground};"><tr><td align="center" style="padding:28px 12px 36px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
<tr><td style="padding:0 8px 18px;font:800 22px/1 ${DISPLAY};${WIDE}letter-spacing:-0.03em;color:${C.ink};">Glowleaf</td></tr>
<tr><td style="background:${C.surface};border-radius:18px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
  ${band}
  <tr><td class="card-pad" style="padding:32px 36px 8px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td valign="top">
        ${context}
        <h1 class="h1" style="margin:0 0 22px;font:800 34px/1.05 ${DISPLAY};${WIDE}letter-spacing:-0.035em;color:${C.ink};">${esc(o.headline)}</h1>
      </td>
      <td valign="top" align="right" width="96" style="padding:0 0 0 12px;"><img class="drop" src="${DROP}" width="96" height="108" alt="" style="display:block;width:96px;height:108px;border:0;outline:none;"></td>
    </tr></table>
    ${o.content}
  </td></tr>
  </table>
</td></tr>
<tr><td style="padding:20px 10px 0;font:13px/1.6 ${BODY};color:${C.muted};">${o.foot}</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

export const creatorHtml = (o: { inviteId: string; campaign?: string; headline: string; preheader: string; body: string; replyHint: boolean }) =>
  layout({
    preheader: o.preheader,
    context: o.campaign ? `${o.inviteId}, ${o.campaign}` : o.inviteId,
    headline: o.headline,
    content: body(o.body, o.replyHint),
    foot: `If you'd rather not hear from us about future campaigns, just reply "stop" and we won't email you again.`,
  });

type Tone = 'leaf' | 'rose' | 'stone';
export const STATUS_TONE: Record<string, Tone> = { CONFIRMED: 'leaf', DECLINED: 'stone', NO_RESPONSE: 'stone', ESCALATED: 'rose' };
const ON_INK: Record<Tone, string> = { leaf: C.leafOnInk, rose: C.roseOnInk, stone: C.stoneOnInk };
const BAR: Record<Tone, string> = { leaf: C.leaf, rose: C.rose, stone: C.stone };

/** The run page's outcome bar, in table cells: one segment per status, sized by count. */
function outcomeBar(statuses: string[]) {
  const order: [string, Tone][] = [['CONFIRMED', 'leaf'], ['ESCALATED', 'rose'], ['DECLINED', 'stone'], ['NO_RESPONSE', 'stone']];
  const total = Math.max(1, statuses.length);
  const segs = order
    .map(([s, tone]) => ({ n: statuses.filter((x) => x === s).length, tone }))
    .filter((s) => s.n > 0)
    .map((s, k, all) => `<td width="${Math.round((s.n / total) * 100)}%" style="height:10px;background:${BAR[s.tone]};${k === 0 ? 'border-radius:5px 0 0 5px;' : ''}${k === all.length - 1 ? 'border-radius:' + (k === 0 ? '5px' : '0 5px 5px 0') + ';' : ''}font-size:0;line-height:0;">&nbsp;</td>`)
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border-collapse:separate;"><tr>${segs}</tr></table>`;
}

function tally(statuses: string[]) {
  const cells: [string, string, Tone][] = [
    ['Confirmed', 'CONFIRMED', 'leaf'],
    ['Declined', 'DECLINED', 'stone'],
    ['No response', 'NO_RESPONSE', 'stone'],
    ['Escalated', 'ESCALATED', 'rose'],
  ];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;"><tr>${cells
    .map(
      ([label, s, tone]) => `<td valign="top" width="25%" style="padding:0 8px 0 0;">
  <div style="font:800 30px/1 ${DISPLAY};${WIDE}color:${tone === 'stone' ? C.ink : BAR[tone]};">${statuses.filter((x) => x === s).length}</div>
  <div style="margin:6px 0 0;font:13px/1.3 ${BODY};color:${C.muted};">${label}</div>
</td>`,
    )
    .join('')}</tr></table>`;
}

/** Each summary line is kept whole as one text run, so text extraction returns it exactly. */
export function summaryHtml(lines: string[], counts: string) {
  const statuses = lines.map((l) => l.split(' | ')[1] ?? '');
  const rows = lines
    .map((line, k) => {
      const colour = ON_INK[STATUS_TONE[statuses[k]] ?? 'stone'];
      const border = k < lines.length - 1 ? 'border-bottom:1px solid #24382f;' : '';
      return `<tr><td style="padding:12px 0;${border}font:600 17px/1.4 ${BODY};color:${C.onInk};font-variant-numeric:tabular-nums;"><span style="display:inline-block;width:10px;height:10px;border-radius:5px;background:${colour};margin-right:12px;vertical-align:1px;"></span>${esc(line)}</td></tr>`;
    })
    .join('');
  return layout({
    preheader: counts,
    headline: 'Every invitation has settled',
    content:
      tally(statuses) +
      outcomeBar(statuses) +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 26px;background:${C.ink};border-radius:14px;border-collapse:separate;">
<tr><td style="padding:20px 24px 2px;font:700 15px/1.4 ${BODY};color:${C.onInkMuted};">Creator outreach summary</td></tr>
<tr><td style="padding:6px 24px 10px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${rows}</table></td></tr>
</table>`,
    foot: 'Glowleaf outreach system. No fee above the approved maximum was offered or confirmed.',
  });
}

export function escalationHtml(o: { inviteId: string; name: string; detail: string; asked: string; campaign: string; quote: string }) {
  return layout({
    preheader: `${o.name} asked for ${o.asked}. This needs your decision.`,
    band: { text: 'Needs your decision', tone: 'rose' },
    headline: `${o.name} asked for ${o.asked}`,
    content:
      p(o.detail, `color:${C.muted};font-size:14px;`) +
      p(`The ${o.campaign} brief doesn't cover this. Nothing has been agreed or refused.`) +
      `<p style="margin:0 0 8px;font:600 13px/1.4 ${BODY};color:${C.muted};">Their message</p>` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 26px;background:${C.roseTint};border-radius:14px;border-collapse:separate;"><tr><td style="padding:16px 20px;border-left:4px solid ${C.rose};border-radius:14px;font:16px/1.6 ${BODY};color:${C.ink};">${esc(o.quote).replace(/\n/g, '<br>')}</td></tr></table>`,
    foot: 'Reply to the creator directly, or upload a new roster once you have decided.',
  });
}

export function rejectionHtml(messages: string[]) {
  return layout({
    preheader: 'Your creator roster could not be processed. No emails were sent to creators.',
    band: { text: 'Nothing was sent to creators', tone: 'rose' },
    headline: 'Your roster needs a fix',
    content:
      p('Your creator roster could not be processed, and no emails were sent to creators. Please fix the following and upload again:') +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 26px;background:${C.raised};border-radius:14px;border-collapse:separate;"><tr><td style="padding:16px 22px 8px;">${messages
        .map((m) => `<p style="margin:0 0 10px;padding-left:16px;border-left:3px solid ${C.rose};font:15px/1.5 ${BODY};color:${C.ink};">${esc(m)}</p>`)
        .join('')}</td></tr></table>`,
    foot: 'Glowleaf outreach system.',
  });
}
