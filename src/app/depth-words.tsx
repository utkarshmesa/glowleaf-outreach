import type { CSSProperties } from 'react';

// The negotiation's own vocabulary, set huge and expanded, drifting at three depths around the serum drop.
// Back rows are blurred (out of focus), the front row is sharp and passes in front of the drop. Decorative only.
const ROWS: { words: string[]; depth: 'back' | 'mid' | 'front'; speed: number; reverse?: boolean }[] = [
  { words: ['OFFER', 'COUNTER', 'REMINDER', 'CLARIFY'], depth: 'back', speed: 90 },
  { words: ['CONFIRMED', 'DECLINED', 'NO_RESPONSE'], depth: 'mid', speed: 70, reverse: true },
  { words: ['ESCALATED', 'SUMMARY', 'NEVER ABOVE MAX'], depth: 'front', speed: 55 },
];

export function DepthWords() {
  return (
    <div className="depth" aria-hidden="true">
      {ROWS.map((r) => (
        <div key={r.depth} className={`depth-row d-${r.depth}${r.reverse ? ' rev' : ''}`} style={{ '--speed': `${r.speed}s` } as CSSProperties}>
          {/* the track holds the words twice so the drift loops without a seam */}
          <div className="depth-track">
            {[...r.words, ...r.words].map((w, k) => (
              <span key={k}>{w}</span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
