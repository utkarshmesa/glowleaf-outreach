// Cut points for quoted history. The Gmail header ("On ... wrote:") may wrap onto a second line.
const CUTS = [
  /^On\b[^\n]*(?:\n[^\n]*)?wrote:\s*$/m,
  /^-{2,}\s*Original Message\s*-{2,}/im,
  /^From: .+$/m,
  /^_{5,}/m,
];

/** Returns only the new text of an email reply, without quoted history. */
export function stripQuoted(text: string): string {
  let t = text.replace(/\r\n/g, '\n');
  for (const re of CUTS) {
    const m = t.match(re);
    if (m?.index != null) t = t.slice(0, m.index);
  }
  return t
    .split('\n')
    .filter((l) => !l.trimStart().startsWith('>'))
    .join('\n')
    .trim();
}
