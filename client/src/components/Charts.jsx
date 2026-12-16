// Ergebnis-Visualisierungen. Größen in cqw (relativ zur Folienbreite), damit alles auf Beamer,
// im Editor und im PDF gleich aussieht.
const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);

export function PollBars({ slide, result, theme, revealed }) {
  const counts = result?.counts || slide.options.map(() => 0);
  const total = result?.respondents || 0;
  const max = Math.max(1, ...counts);
  const showCorrect = revealed && slide.correct?.length > 0;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1cqw', width: '100%' }}>
      {slide.options.map((o, i) => {
        const correct = slide.correct?.includes(i);
        const color = showCorrect ? (correct ? '#16a34a' : theme.muted) : theme.palette[i % theme.palette.length];
        return (
          <div key={i} style={{ opacity: showCorrect && !correct ? 0.55 : 1, transition: 'opacity .4s' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1cqw', marginBottom: '0.4cqw', fontSize: '1.9cqw', fontWeight: 600 }}>
              {o.image && <img src={o.image} alt="" style={{ height: '3.4cqw', width: '3.4cqw', objectFit: 'cover', borderRadius: '0.5cqw' }} />}
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {showCorrect && correct ? '✓ ' : ''}{o.text || `Antwort ${i + 1}`}
              </span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                {counts[i]} <span style={{ color: theme.muted, fontWeight: 500 }}>({pct(counts[i], total)} %)</span>
              </span>
            </div>
            <div style={{ height: '2.6cqw', background: theme.surface, borderRadius: '0.6cqw', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${(counts[i] / max) * 100}%`, background: color, borderRadius: '0.6cqw', transition: 'width 500ms cubic-bezier(.2,.8,.2,1)' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function PollPie({ slide, result, theme, revealed }) {
  const counts = result?.counts || slide.options.map(() => 0);
  const sum = counts.reduce((a, b) => a + b, 0);
  const total = result?.respondents || 0;
  const showCorrect = revealed && slide.correct?.length > 0;
  let angle = -Math.PI / 2;
  const R = 100;
  const arcs = counts.map((c, i) => {
    const frac = sum ? c / sum : 0;
    const a0 = angle;
    const a1 = angle + frac * Math.PI * 2;
    angle = a1;
    if (frac === 0) return null;
    if (frac >= 0.9999) return <circle key={i} r={R} fill={theme.palette[i % theme.palette.length]} />;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const d = `M0,0 L${R * Math.cos(a0)},${R * Math.sin(a0)} A${R},${R} 0 ${large} 1 ${R * Math.cos(a1)},${R * Math.sin(a1)} Z`;
    return <path key={i} d={d} fill={theme.palette[i % theme.palette.length]} stroke={theme.bg} strokeWidth="2" opacity={showCorrect && !slide.correct.includes(i) ? 0.35 : 1} />;
  });
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '4cqw', width: '100%', height: '100%' }}>
      <svg viewBox="-105 -105 210 210" style={{ height: '100%', maxHeight: '28cqw', aspectRatio: '1' }}>
        {sum ? arcs : <circle r={R} fill={theme.surface} />}
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9cqw', fontSize: '1.9cqw', flex: 1, minWidth: 0 }}>
        {slide.options.map((o, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '1cqw', opacity: showCorrect && !slide.correct.includes(i) ? 0.55 : 1 }}>
            <span style={{ width: '1.8cqw', height: '1.8cqw', borderRadius: '0.4cqw', background: theme.palette[i % theme.palette.length], flexShrink: 0 }} />
            <span style={{ flex: 1, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {showCorrect && slide.correct.includes(i) ? '✓ ' : ''}{o.text || `Antwort ${i + 1}`}
            </span>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{counts[i]} <span style={{ color: theme.muted }}>({pct(counts[i], total)} %)</span></span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RankingBars({ slide, result, theme }) {
  const n = slide.items.length;
  const points = result?.points || slide.items.map(() => 0);
  const resp = result?.respondents || 0;
  const rows = slide.items.map((text, i) => ({ text, i, points: points[i], avgPlace: resp ? n + 1 - points[i] / resp : null }));
  rows.sort((a, b) => b.points - a.points || a.i - b.i);
  const max = Math.max(1, ...points);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2cqw', width: '100%' }}>
      {rows.map((r, rank) => (
        <div key={r.i} style={{ display: 'flex', alignItems: 'center', gap: '1.2cqw' }}>
          <div style={{ width: '3.4cqw', fontSize: '2.4cqw', fontWeight: 800, color: theme.accent, textAlign: 'center' }}>{resp ? rank + 1 : '–'}</div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', fontSize: '1.9cqw', fontWeight: 600, marginBottom: '0.4cqw' }}>
              <span style={{ flex: 1 }}>{r.text}</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                {r.points} Pkt.{r.avgPlace ? <span style={{ color: theme.muted, fontWeight: 500 }}> · Ø Platz {r.avgPlace.toFixed(1).replace('.', ',')}</span> : null}
              </span>
            </div>
            <div style={{ height: '2.2cqw', background: theme.surface, borderRadius: '0.6cqw', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${(r.points / max) * 100}%`, background: theme.palette[r.i % theme.palette.length], transition: 'width 500ms cubic-bezier(.2,.8,.2,1)' }} />
            </div>
          </div>
        </div>
      ))}
      <div style={{ fontSize: '1.3cqw', color: theme.muted }}>Platz 1 = {n} Punkte, Platz {n} = 1 Punkt</div>
    </div>
  );
}

function densityPath(counts, min, width, height) {
  const steps = 80;
  const span = counts.length - 1;
  const bw = Math.max(0.3, span / 10);
  const pts = [];
  let maxD = 0;
  for (let k = 0; k <= steps; k++) {
    const x = (k / steps) * span;
    let d = 0;
    counts.forEach((c, v) => { d += c * Math.exp(-((x - v) ** 2) / (2 * bw * bw)); });
    pts.push([x, d]);
    if (d > maxD) maxD = d;
  }
  if (!maxD) return '';
  const sx = (x) => (x / span) * width;
  const sy = (d) => height - (d / maxD) * height;
  return `M0,${height} ` + pts.map(([x, d]) => `L${sx(x).toFixed(1)},${sy(d).toFixed(1)}`).join(' ') + ` L${width},${height} Z`;
}

export function ScaleChart({ slide, result, theme }) {
  const values = Array.from({ length: slide.max - slide.min + 1 }, (_, i) => slide.min + i);
  const many = slide.statements.length > 2;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: many ? '1.4cqw' : '2.6cqw', width: '100%' }}>
      {slide.statements.map((st, si) => {
        const r = result?.statements?.[si] || { counts: values.map(() => 0), sum: 0, n: 0 };
        const avg = r.n ? r.sum / r.n : null;
        const color = theme.palette[si % theme.palette.length];
        const W = 1000;
        const Hc = many ? 60 : 110;
        const pos = avg != null ? ((avg - slide.min) / (slide.max - slide.min)) * 100 : null;
        return (
          <div key={si}>
            <div style={{ display: 'flex', fontSize: '1.9cqw', fontWeight: 600, marginBottom: '0.4cqw' }}>
              <span style={{ flex: 1 }}>{st}</span>
              <span style={{ color: theme.accent, fontVariantNumeric: 'tabular-nums' }}>{avg != null ? `Ø ${avg.toFixed(1).replace('.', ',')}` : '–'}</span>
            </div>
            <div style={{ position: 'relative', padding: '0 1.5cqw' }}>
              <svg viewBox={`0 0 ${W} ${Hc}`} preserveAspectRatio="none" style={{ width: '100%', height: slide.statements.length === 1 ? '13cqw' : many ? '3.6cqw' : '6.5cqw', display: 'block' }}>
                <path d={densityPath(r.counts, slide.min, W, Hc)} fill={color} opacity="0.45" style={{ transition: 'd 500ms ease' }} />
              </svg>
              <div style={{ position: 'relative', height: '0.8cqw', background: theme.surface, borderRadius: '1cqw' }}>
                {pos != null && (
                  <div style={{ position: 'absolute', left: `${pos}%`, top: '50%', width: '2.2cqw', height: '2.2cqw', marginLeft: '-1.1cqw', marginTop: '-1.1cqw', borderRadius: '50%', background: color, border: `0.35cqw solid ${theme.bg}`, transition: 'left 500ms ease' }} />
                )}
              </div>
              <div style={{ position: 'relative', height: '2.2cqw', fontSize: '1.4cqw', color: theme.muted, marginTop: '0.5cqw' }}>
                {values.map((v, vi) => (
                  <span key={v} style={{ position: 'absolute', left: `${(vi / (values.length - 1)) * 100}%`, transform: 'translateX(-50%)', whiteSpace: 'nowrap' }}>
                    <b style={{ color: theme.fg }}>{v}</b>&nbsp;({r.counts[vi] || 0})
                  </span>
                ))}
              </div>
            </div>
          </div>
        );
      })}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.5cqw', color: theme.muted }}>
        <span>{slide.min} = {slide.minLabel}</span>
        <span>{slide.max} = {slide.maxLabel}</span>
      </div>
    </div>
  );
}

export function Leaderboard({ list = [], theme }) {
  if (!list.length)
    return <div style={{ fontSize: '2.2cqw', color: theme.muted, textAlign: 'center' }}>Noch keine Punkte. Quizfragen sind Abstimmungen mit markierter richtiger Antwort.</div>;
  const medals = ['🥇', '🥈', '🥉'];
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.8cqw', width: '70%', marginInline: 'auto' }}>
      {list.map((p, i) => (
        <li key={i} style={{ display: 'flex', alignItems: 'center', gap: '1.5cqw', padding: '0.8cqw 1.6cqw', background: theme.surface, borderRadius: '1cqw', fontSize: i < 3 ? '2.4cqw' : '1.9cqw', fontWeight: 700, animation: `wc-pop 400ms ease ${i * 60}ms both` }}>
          <span style={{ width: '3cqw', textAlign: 'center' }}>{medals[i] || i + 1}</span>
          <span style={{ flex: 1 }}>{p.nick}</span>
          <span style={{ color: theme.accent, fontVariantNumeric: 'tabular-nums' }}>{p.score}</span>
        </li>
      ))}
    </ol>
  );
}
