import katex from 'katex';
import 'katex/dist/katex.min.css';

// Unterstützt: "- " / "* " Aufzählungen, "1. " Nummerierung, **fett**, $Formel$ und $$Formel$$ (LaTeX).
function renderInline(text, keyBase) {
  const out = [];
  const re = /(\$\$[^$]+\$\$|\$[^$\n]+\$|\*\*[^*]+\*\*)/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**')) out.push(<strong key={`${keyBase}-${i++}`}>{tok.slice(2, -2)}</strong>);
    else {
      const display = tok.startsWith('$$');
      const tex = display ? tok.slice(2, -2) : tok.slice(1, -1);
      let html;
      try {
        html = katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html' });
      } catch {
        html = tex;
      }
      out.push(<span key={`${keyBase}-${i++}`} dangerouslySetInnerHTML={{ __html: html }} />);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function RichText({ text = '', style }) {
  const lines = text.split('\n');
  const blocks = [];
  let list = null;
  lines.forEach((line, idx) => {
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const num = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (bullet || num) {
      const kind = bullet ? 'ul' : 'ol';
      if (!list || list.kind !== kind) {
        list = { kind, items: [] };
        blocks.push(list);
      }
      list.items.push(renderInline(bullet ? bullet[1] : num[2], `l${idx}`));
    } else {
      list = null;
      if (line.trim()) blocks.push({ kind: 'p', content: renderInline(line, `p${idx}`) });
      else blocks.push({ kind: 'gap' });
    }
  });
  return (
    <div style={style}>
      {blocks.map((b, i) => {
        if (b.kind === 'gap') return <div key={i} style={{ height: '0.5em' }} />;
        if (b.kind === 'p') return <p key={i} style={{ margin: '0 0 0.35em' }}>{b.content}</p>;
        const Tag = b.kind;
        return (
          <Tag key={i} style={{ margin: '0 0 0.4em', paddingLeft: '1.3em', listStyle: b.kind === 'ul' ? 'disc' : 'decimal' }}>
            {b.items.map((it, j) => <li key={j} style={{ marginBottom: '0.25em' }}>{it}</li>)}
          </Tag>
        );
      })}
    </div>
  );
}
