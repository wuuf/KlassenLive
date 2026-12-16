import { useMemo, useState } from 'react';

const W = 1000;
const H = 470;
const PAD = 6;
let measureCtx;

function measure(text, size, font) {
  measureCtx ||= document.createElement('canvas').getContext('2d');
  measureCtx.font = `700 ${size}px ${font}`;
  return measureCtx.measureText(text).width;
}

const hit = (a, b) => a.x < b.x + b.w + PAD && a.x + a.w + PAD > b.x && a.y < b.y + b.h + PAD && a.y + a.h + PAD > b.y;

/**
 * Deterministisches Layout: der häufigste Begriff in die Mitte, alle weiteren auf einer Spirale
 * nach außen, ohne Überlappung. Passt nicht alles, wird insgesamt verkleinert.
 */
export function layoutWords(list, font) {
  if (!list.length) return [];
  const max = list[0].count;
  const min = list[list.length - 1].count;
  const n = list.length;
  let top = n > 50 ? 80 : n > 20 ? 100 : 130;
  const base = n > 50 ? 15 : n > 20 ? 20 : 26;
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = attempt === 0 ? 1 : 0.85 ** attempt;
    const placed = [];
    let failed = 0;
    for (const w of list) {
      const t = max === min ? 0.7 : Math.sqrt((w.count - min) / (max - min));
      const size = Math.max(11, (base + (top - base) * t) * scale);
      const bw = Math.min(measure(w.text, size, font), W - 10);
      const bh = size * 1.05;
      let ok = null;
      for (let s = 0; s < 2400; s++) {
        const a = s * 0.11;
        const r = 2.2 * a;
        const cx = r * Math.cos(a) * 1.9;
        const cy = r * Math.sin(a);
        const rect = { x: W / 2 + cx - bw / 2, y: H / 2 + cy - bh / 2, w: bw, h: bh };
        if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > W || rect.y + rect.h > H) {
          if (r > W) break;
          continue;
        }
        if (!placed.some((p) => hit(rect, p))) { ok = rect; break; }
      }
      if (ok) placed.push({ ...w, ...ok, size });
      else failed++;
    }
    if (!failed || attempt === 5) return placed;
  }
  return [];
}

/**
 * Wortwolke: häufige Begriffe groß und mittig. Identische Begriffe (Groß-/Kleinschreibung egal)
 * sind serverseitig bereits zusammengefasst. Mit onRemove kann die Lehrkraft Begriffe per Klick löschen.
 */
export default function WordCloud({ words = {}, palette, fg, onRemove, fontFamily = 'system-ui, sans-serif' }) {
  const list = useMemo(
    () =>
      Object.entries(words)
        .map(([key, w]) => ({ key, text: w.text, count: w.count }))
        .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
        .slice(0, 100),
    [words]
  );
  const sig = list.map((w) => `${w.key}:${w.count}`).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const placed = useMemo(() => layoutWords(list, fontFamily), [sig, fontFamily]);
  const [hover, setHover] = useState(null);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Wortwolke">
      {placed.map((w, i) => (
        <g
          key={w.key}
          style={{ transform: `translate(${w.x + w.w / 2}px, ${w.y + w.h / 2}px)`, transition: 'transform 600ms ease', cursor: onRemove ? 'pointer' : 'default' }}
          onMouseEnter={() => onRemove && setHover(w.key)}
          onMouseLeave={() => setHover(null)}
          onClick={() => onRemove?.(w.key, w.text)}
        >
          {onRemove && <rect x={-w.w / 2 - 4} y={-w.h / 2} width={w.w + 8} height={w.h} fill="transparent" />}
          <text
            textAnchor="middle"
            dominantBaseline="central"
            style={{
              fontSize: w.size, fontWeight: 700, fontFamily,
              fill: hover === w.key ? '#ef4444' : palette[i % palette.length] || fg,
              textDecoration: hover === w.key ? 'line-through' : 'none',
              transition: 'font-size 600ms ease',
              animation: 'wc-pop 400ms ease',
              transformBox: 'fill-box', transformOrigin: 'center',
            }}
          >
            {w.text}
            <title>{onRemove ? `„${w.text}“ (${w.count}×) – klicken zum Entfernen` : `${w.text} (${w.count}×)`}</title>
          </text>
        </g>
      ))}
    </svg>
  );
}
