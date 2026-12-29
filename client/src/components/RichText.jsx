import katex from 'katex';
import 'katex/dist/katex.min.css';

// Unterstützt: Aufzählungen ("- ", "1. ", auch eingerückt), ### Zwischenüberschrift, > Zitat, Tabellen (| a | b |),
// ```-Codeblöcke, **fett**, *kursiv*, ~~durchgestrichen~~, `Code`, [Link](https://…), $Formel$ und $$Formel$$ (LaTeX).
// Ein Backslash hebt Sonderzeichen auf: \$ \*

function Formula({ tex, display }) {
  let html;
  try {
    html = katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html' });
  } catch {
    return tex;
  }
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

const INLINE = /\\([*$`|#>~[\].-])|(`+)(.+?)\2(?!`)|\$\$([^$]+)\$\$|\$([^$\n]+)\$|\*\*(.+?)\*\*(?!\*)|\*([^\s*](?:[^*\n]*[^\s*])?)\*|~~([^~\n]+)~~|\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s()]+(?:\([^\s()]*\)[^\s()]*)*)\)/g;
const WORD = /[\p{L}\p{N}*]/u;

function renderInline(text, keyBase) {
  const out = [];
  const re = new RegExp(INLINE);
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    const [tok, esc, , code, block, math, bold, italic, strike, label, href] = m;
    // Sternchen im Wort sind kein Kursivdruck (Schüler*innen, 3*4*5)
    if (italic !== undefined && (WORD.test(text[m.index - 1] || '') || WORD.test(text[m.index + tok.length] || ''))) {
      re.lastIndex = m.index + 1;
      continue;
    }
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${keyBase}-${i++}`;
    if (esc) out.push(esc);
    else if (code !== undefined) out.push(<code key={key} style={{ fontFamily: MONO, fontSize: '0.9em', background: 'rgb(127 127 127 / 0.18)', borderRadius: '0.2em', padding: '0.05em 0.3em' }}>{code}</code>);
    else if (block !== undefined) out.push(<Formula key={key} tex={block} display />);
    else if (math !== undefined) out.push(<Formula key={key} tex={math} />);
    else if (bold !== undefined) out.push(<strong key={key}>{renderInline(bold, key)}</strong>);
    else if (italic !== undefined) out.push(<em key={key}>{renderInline(italic, key)}</em>);
    else if (strike !== undefined) out.push(<s key={key}>{renderInline(strike, key)}</s>);
    else out.push(<a key={key} href={href} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>{renderInline(label, key)}</a>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/** Überschriften: nur Formeln. "5 $ und 10 $" bleibt Text. */
export function MathText({ text = '' }) {
  return text.split(/(\$(?![\s$])[^$\n]*[^\s$]\$(?!\d)|\$[^\s$]\$(?!\d))/).map((t, i) => (i % 2 ? <Formula key={i} tex={t.slice(1, -1)} /> : t));
}

const splitRow = (line) =>
  line.trim().replace(/^\|/, '').replace(/([^\\])\|$/, '$1').split(/\|/).reduce((cells, c) => {
    // "\|" gehört zum Zellinhalt
    if (cells.length && cells[cells.length - 1].endsWith('\\')) cells[cells.length - 1] += `|${c}`;
    else cells.push(c);
    return cells;
  }, []).map((c) => c.trim());
const SEPARATOR = /^\s*\|\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

function parseBlocks(text) {
  const lines = text.split('\n');
  const blocks = [];
  let stack = []; // offene Listenebenen, von außen nach innen
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      const end = lines.findIndex((l, j) => j > i && /^\s*```\s*$/.test(l));
      if (end > 0) {
        blocks.push({ kind: 'code', text: lines.slice(i + 1, end).join('\n') });
        stack = [];
        i = end;
        continue;
      }
    }
    const li = line.match(/^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)$/);
    if (li) {
      const indent = li[1].length;
      const kind = li[2] ? 'ol' : 'ul';
      while (stack.length && (indent < stack[stack.length - 1].indent || (indent === stack[stack.length - 1].indent && stack[stack.length - 1].kind !== kind))) stack.pop();
      let list = stack[stack.length - 1];
      if (!list || indent >= list.indent + 2) {
        const parent = list;
        list = { kind, indent, start: Number(li[2]) || 1, items: [] };
        if (parent) parent.items[parent.items.length - 1].children.push(list);
        else blocks.push(list);
        stack.push(list);
      }
      list.items.push({ lines: [li[3]], children: [] });
      continue;
    }
    if (stack.length && /^\s{2,}\S/.test(line)) {
      const { items } = stack[stack.length - 1];
      items[items.length - 1].lines.push(line.trim());
      continue;
    }
    stack = [];
    if (/^\s*\|/.test(line) && SEPARATOR.test(lines[i + 1] || '')) {
      const align = splitRow(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : 'left'));
      const rows = [];
      let j = i + 2;
      while (/^\s*\|/.test(lines[j] || '')) rows.push(splitRow(lines[j++]));
      blocks.push({ kind: 'table', align, head: splitRow(line), rows });
      i = j - 1;
      continue;
    }
    const head = line.match(/^#{1,6}\s+(.+)$/);
    const quote = line.match(/^>\s?(.*)$/);
    if (head) blocks.push({ kind: 'h', text: head[1] });
    else if (quote) {
      const prev = blocks[blocks.length - 1];
      if (prev?.kind === 'quote') prev.lines.push(quote[1]);
      else blocks.push({ kind: 'quote', lines: [quote[1]] });
    } else blocks.push(line.trim() ? { kind: 'p', text: line } : { kind: 'gap' });
  }
  return blocks;
}

const withBreaks = (lines, key) => lines.flatMap((l, i) => (i ? [<br key={`${key}b${i}`} />, ...renderInline(l, `${key}l${i}`)] : renderInline(l, `${key}l${i}`)));

function List({ list, nested }) {
  const Tag = list.kind;
  return (
    <Tag start={list.kind === 'ol' && list.start !== 1 ? list.start : undefined} style={{ margin: nested ? '0.2em 0 0' : '0 0 0.4em', paddingLeft: '1.3em', listStyle: list.kind === 'ol' ? 'decimal' : nested ? 'circle' : 'disc' }}>
      {list.items.map((it, j) => (
        <li key={j} style={{ marginBottom: '0.25em' }}>
          {withBreaks(it.lines, `i${j}`)}
          {it.children.map((c, k) => <List key={k} list={c} nested />)}
        </li>
      ))}
    </Tag>
  );
}

function Table({ table }) {
  const cell = (i, head) => ({ textAlign: table.align[i] || 'left', padding: '0.3em 0.7em', borderBottom: `${head ? '0.1em' : '1px'} solid rgb(127 127 127 / 0.55)`, fontWeight: head ? 700 : 400 });
  return (
    <table style={{ borderCollapse: 'collapse', margin: '0.2em 0 0.6em', fontSize: '0.9em' }}>
      <thead><tr>{table.head.map((c, i) => <th key={i} style={cell(i, true)}>{renderInline(c, `h${i}`)}</th>)}</tr></thead>
      <tbody>
        {table.rows.map((r, j) => <tr key={j}>{table.head.map((_, i) => <td key={i} style={cell(i)}>{renderInline(r[i] || '', `c${j}-${i}`)}</td>)}</tr>)}
      </tbody>
    </table>
  );
}

export default function RichText({ text = '', style }) {
  return (
    <div style={style}>
      {parseBlocks(text).map((b, i) => {
        switch (b.kind) {
          case 'gap': return <div key={i} style={{ height: '0.5em' }} />;
          case 'p': return <p key={i} style={{ margin: '0 0 0.35em' }}>{renderInline(b.text, `p${i}`)}</p>;
          case 'h': return <p key={i} style={{ margin: '0 0 0.35em', fontSize: '1.15em', fontWeight: 700 }}>{renderInline(b.text, `h${i}`)}</p>;
          case 'quote': return <blockquote key={i} style={{ margin: '0 0 0.5em', paddingLeft: '0.8em', borderLeft: '0.2em solid currentColor', opacity: 0.85 }}>{withBreaks(b.lines, `q${i}`)}</blockquote>;
          case 'code': return <pre key={i} style={{ margin: '0 0 0.5em', padding: '0.6em 0.8em', fontFamily: MONO, fontSize: '0.8em', lineHeight: 1.4, background: 'rgb(127 127 127 / 0.15)', borderRadius: '0.4em', whiteSpace: 'pre-wrap', textAlign: 'left' }}>{b.text}</pre>;
          case 'table': return <Table key={i} table={b} />;
          default: return <List key={i} list={b} />;
        }
      })}
    </div>
  );
}
