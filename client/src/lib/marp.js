// Import von Marp-Präsentationen (Markdown) in das Folienmodell von KlassenLive.
// Läuft komplett im Browser. Ohne Abhängigkeiten, damit sich der Parser unter Node testen lässt.

export const MAX_SLIDES = 100;
const MAX_BODY = 5000;

const DIRECTIVES = new Set([
  'marp', 'theme', 'style', 'headingDivider', 'size', 'math', 'title', 'author', 'description', 'keywords', 'url', 'image', 'lang',
  'paginate', 'header', 'footer', 'class', 'backgroundColor', 'backgroundImage', 'backgroundPosition', 'backgroundRepeat',
  'backgroundSize', 'color', 'transition',
]);

// ---------- Platzhalter: schützen Code, Formeln und Escapes vor den Textersetzungen ----------

const OPEN = '\uE000';
const CLOSE = '\uE001';
const TOKEN = /\uE000(\d+)\uE001/g;
const isTokenLine = (l, store, kind) => {
  const m = l.match(/^\s*\uE000(\d+)\uE001\s*$/);
  return Boolean(m && store[m[1]].kind === kind);
};

/** Sehr einfacher YAML-Leser: "schlüssel: wert" und Listen. Eingerückte Blöcke (style: |) werden übersprungen. */
function parseYaml(text) {
  const out = {};
  let key = null;
  for (const line of text.split('\n')) {
    const item = line.match(/^\s*-\s+(.*)$/);
    const pair = line.match(/^\s{0,1}([\w-]+)\s*:(?:\s+(.*)|\s*)$/);
    if (pair) {
      key = pair[1];
      out[key] = unquote(pair[2] || '');
    } else if (item && key && !/^[|>]/.test(out[key])) {
      out[key] = [out[key], unquote(item[1])].filter(Boolean).join(' ');
    }
  }
  return out;
}
const unquote = (v) => v.trim().replace(/^(["'])(.*)\1$/, '$2');
const classList = (v) => String(v || '').replace(/[[\],"']/g, ' ').split(/\s+/).filter(Boolean);

function parseDivider(v) {
  const nums = (String(v ?? '').match(/[1-6]/g) || []).map(Number);
  if (!nums.length) return [];
  return /\[|\s/.test(String(v).trim()) ? nums : Array.from({ length: nums[0] }, (_, i) => i + 1);
}

const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
const RULER = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', ndash: '–', mdash: '—', hellip: '…', rarr: '→', larr: '←', harr: '↔', times: '×', middot: '·', bull: '•', euro: '€', deg: '°', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß' };
const decodeEntities = (s) =>
  s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
    if (name) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : all;
    const n = hex ? parseInt(hex, 16) : Number(dec);
    return n > 31 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });

const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', n: 'ⁿ' };
const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '−': '₋', n: 'ₙ' };
const mapChars = (s, map) => ([...s].every((c) => map[c]) ? [...s].map((c) => map[c]).join('') : s);

/**
 * Liest eine Marp-Datei.
 * Ergebnis: { title, theme, slides: [{ layout, title, subtitle, body, images: [quelle] }], notes, truncated }
 */
export function parseMarp(source) {
  let text = String(source).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[\uE000\uE001]/g, '').replace(/\t/g, '    ');

  let front = {};
  const fm = text.match(/^\s*---[ ]*\n([\s\S]*?)\n---[ ]*(?:\n|$)/);
  if (fm && /^\s*(?:#.*\n\s*)*[\w-]+\s*:/.test(fm[1])) {
    front = parseYaml(fm[1]);
    text = text.slice(fm[0].length);
  }

  const store = [];
  const keep = (kind, value) => `${OPEN}${store.push({ kind, value }) - 1}${CLOSE}`;

  // 1. Codeblöcke
  const lines = [];
  let fence = null;
  for (const line of text.split('\n')) {
    if (fence) {
      const end = line.match(/^\s*(`{3,}|~{3,})\s*$/);
      if (end && end[1][0] === fence.mark[0] && end[1].length >= fence.mark.length) {
        lines.push(keep('fence', fence.lines.join('\n')));
        fence = null;
      } else fence.lines.push(line.slice(Math.min(fence.indent, line.search(/\S|$/))));
      continue;
    }
    const start = line.match(/^(\s*)(`{3,}|~{3,})([^`]*)$/);
    if (start) fence = { indent: start[1].length, mark: start[2], lines: [] };
    else lines.push(line);
  }
  if (fence) lines.push(keep('fence', fence.lines.join('\n')));
  text = lines.join('\n');

  // 2. Code im Text, Kommentare (Direktiven und Sprechernotizen), Escapes, Formeln
  text = text.replace(/(`+)([^`\n](?:[^\n]*?[^`\n])?)\1(?!`)/g, (_, __, code) => keep('code', code.trim()));
  let notes = 0;
  text = text.replace(/<!--([\s\S]*?)-->/g, (_, raw) => {
    const content = raw.replace(TOKEN, (__, i) => store[i].value).trim();
    if (!content || content === 'fit') return '';
    const yaml = parseYaml(content);
    if (Object.keys(yaml).some((k) => DIRECTIVES.has(k.replace(/^_/, '')))) return keep('directive', yaml);
    if (!/^(prettier-ignore|markdownlint|\$)/.test(content)) notes++;
    return '';
  });
  text = text.replace(/<(style|script)\b[\s\S]*?<\/\1\s*>/gi, '');
  text = text.replace(
    /\\([!-/:-@[-`{-~])|\$\$([\s\S]+?)\$\$|\$(?![\s$])((?:\\[^\n]|[^$\\\n])*(?:\\[^\n]|[^$\\\s]))\$(?!\d)/g,
    (_, esc, block, inline) => {
      if (esc) return keep('escape', esc);
      if (block) return keep('math', `$$${block.trim().replace(/\s*\n\s*/g, ' ')}$$`);
      return keep('math', `$${inline}$`);
    }
  );

  // 3. HTML in Markdown übersetzen, übrige Tags entfernen
  text = text
    .replace(/<(https?:\/\/[^\s<>]+|mailto:[^\s<>]+)>/gi, '[$1]($1)')
    .replace(/<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi, (_, a, b) => `![](<${a ?? b}>)`)
    .replace(/<sup>([^<]*)<\/sup>/gi, (_, s) => mapChars(s, SUP))
    .replace(/<sub>([^<]*)<\/sub>/gi, (_, s) => mapChars(s, SUB))
    .replace(/<(b|strong)>([^<]*)<\/\1>/gi, '**$2**')
    .replace(/<(i|em)>([^<]*)<\/\1>/gi, '*$2*')
    .replace(/<h([1-6])\b[^>]*>/gi, (_, n) => `\n\n${'#'.repeat(n)} `)
    .replace(/<li\b[^>]*>\s*/gi, '\n- ')
    .replace(/<\/(h[1-6]|p|div|li|ul|ol|section)\s*>/gi, '\n')
    .replace(/<br\s*\/?>(\n)?/gi, (_, nl) => nl || '\n')
    .replace(/<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi, '');

  // 4. In Folien teilen
  const directives = toLines(text).flatMap((l) => [...l.matchAll(TOKEN)].map((m) => store[m[1]]).filter((t) => t.kind === 'directive').map((t) => t.value));
  const global = (key) => [...directives].reverse().find((d) => d[key] !== undefined)?.[key] ?? front[key];
  let divider = parseDivider(global('headingDivider'));
  const isParagraph = (l) => l !== undefined && l.trim() && !HEADING.test(l) && !LIST.test(l) && !RULER.test(l) && !/^\s*[>|]/.test(l) && !isTokenLine(l, store, 'fence') && !isTokenLine(l, store, 'directive');

  let parts = [[]];
  let rulers = 0;
  for (const line of toLines(text)) {
    const cur = parts[parts.length - 1];
    const prev = cur[cur.length - 1];
    if (/^ {0,3}(=+|-+)\s*$/.test(line) && isParagraph(prev)) {
      cur[cur.length - 1] = `${line.includes('=') ? '#' : '##'} ${prev.trim()}`; // Überschrift mit Unterstreichung
    } else if (RULER.test(line)) {
      parts.push([]);
      rulers++;
    } else cur.push(line);
  }
  // Gewöhnliches Markdown ohne Folientrenner: an den Hauptüberschriften teilen
  if (!rulers && !divider.length && !/true/i.test(front.marp || '')) divider = [1, 2];
  if (divider.length) {
    parts = parts.flatMap((part) => {
      const out = [[]];
      for (const line of part) {
        const h = line.match(HEADING);
        const cur = out[out.length - 1];
        const filled = cur.some((l) => l.trim() && !isTokenLine(l, store, 'directive'));
        if (h && divider.includes(h[1].length) && filled) out.push([]);
        out[out.length - 1].push(line);
      }
      return out;
    });
  }

  // 5. Folien auswerten
  let classes = classList(front.class);
  const baseClasses = classes;
  const slides = [];
  for (const part of parts) {
    const images = [];
    let own = null;
    const cleaned = part.map((line) =>
      line.replace(TOKEN, (all, i) => {
        if (store[i].kind !== 'directive') return all;
        const d = store[i].value;
        if (d.class !== undefined) classes = classList(d.class);
        if (d._class !== undefined) own = classList(d._class);
        const bg = String(d._backgroundImage || '').match(/url\(\s*(["']?)(.+?)\1\s*\)/);
        if (bg) images.push(bg[2]);
        return '';
      })
    );
    const slide = parseSlide(cleaned, own || classes, images, store);
    if (slide.title || slide.body || slide.images.length) slides.push(slide);
  }

  const theme = String(global('theme') || 'default').toLowerCase();
  const first = slides.find((s) => s.title);
  return {
    title: String(front.title || directives.find((d) => d.title)?.title || first?.title || '').slice(0, 200),
    theme: baseClasses.includes('invert') ? 'dunkel' : theme === 'gaia' ? 'sand' : 'hell',
    slides,
    notes,
    truncated: slides.filter((s) => s.truncated).length,
  };
}

const toLines = (t) => t.split('\n');

function parseSlide(lines, classes, images, store) {
  const restore = (s, plain, inTable) =>
    s.replace(TOKEN, (_, i) => {
      const { kind, value } = store[i];
      if (kind === 'escape') return plain || !/[*$`|#>~[\]\-.]/.test(value) ? value : `\\${value}`;
      if (kind === 'code') return plain ? value : `\`${value}\``;
      if (kind === 'math' && inTable) return value.replace(/\\\||\|/g, (m) => (m === '|' ? '\\vert ' : '\\Vert '));
      return kind === 'fence' ? '' : value;
    });

  // Bilder herausziehen: ![bg right](bild.png "Titel")
  let text = lines.join('\n').replace(/!\[[^\]]*\]\(\s*(?:<([^>\n]*)>|([^\s()]*(?:\([^\s()]*\)[^\s()]*)*))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g, (_, a, b) => {
    const src = restore(a ?? b, true).trim();
    if (src) images.push(src);
    return '';
  });

  // Hervorhebungen vereinheitlichen: *kursiv*, **fett**
  text = decodeEntities(text)
    .replace(/\[([^\]\n]*)\]\(\s*<?([^\s)>]*)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g, (_, label, url) => {
      const href = restore(url, true);
      return /^(https?:\/\/|mailto:)/i.test(href) && label.trim() ? `[${label}](${href.replace(/\)/g, '%29')})` : label;
    })
    .replace(/\*\*\*([^*\n]+)\*\*\*/g, '**$1**')
    .replace(/(^|[^\p{L}\p{N}_])__(?!\s)([^\n]+?)__(?![\p{L}\p{N}_])/gmu, '$1**$2**')
    .replace(/(^|[^\p{L}\p{N}_/])_(?![\s_])([^_\n]+?)_(?![\p{L}\p{N}_])/gmu, '$1*$2*')
    .replace(/\\$/gm, '');

  const plain = (s) =>
    restore(
      s
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\*\*([^\n]+?)\*\*/g, '$1')
        .replace(/(^|[^\p{L}\p{N}*])\*(?![\s*])([^*]*[^\s*])\*(?![\p{L}\p{N}*])/gu, '$1$2')
        .replace(/~~([^~]+)~~/g, '$1'),
      true
    ).trim().slice(0, 300);

  let title = '';
  let subtitle = '';
  let afterTitle = false;
  const body = [];
  let inList = false;
  let onlyHeadings = true;
  const src = text.split('\n');
  src.forEach((raw, idx) => {
    const line = raw.trimEnd();
    if (!line.trim()) {
      if (inList) {
        // Leerzeilen zwischen Listenpunkten trennen die Liste nicht
        const next = src.slice(idx + 1).find((l) => l.trim());
        if (next && (LIST.test(next) || /^\s{2,}/.test(next))) return;
      }
      inList = false;
      if (body.length && body[body.length - 1] !== '') body.push('');
      return;
    }
    const h = line.match(HEADING);
    if (h) {
      inList = false;
      const t = plain(h[2] || '');
      if (!t) return;
      if (!title) {
        title = t;
        afterTitle = true;
      } else if (afterTitle && !subtitle) subtitle = t;
      else {
        body.push(`### ${restore(h[2].replace(/\$/g, '\\$'))}`);
        onlyHeadings = false;
      }
      return;
    }
    afterTitle = false;
    onlyHeadings = false;
    if (isTokenLine(line, store, 'fence')) {
      const code = store[line.match(/\uE000(\d+)/)[1]].value;
      inList = false;
      body.push('```', ...code.split('\n').map((l) => (/^\s*```\s*$/.test(l) ? `${l} ·` : l)), '```');
      return;
    }
    const safe = line.replace(/\$/g, '\\$'); // übrig gebliebene Dollarzeichen sind keine Formeln
    const li = safe.match(LIST);
    if (li && (inList || li[1].length < 4)) {
      inList = true;
      body.push(`${li[1]}${/\d/.test(li[2]) ? li[2] : '-'} ${restore(li[3])}`);
      return;
    }
    if (/^\s*\|/.test(line) || isTableRow(src, idx)) {
      inList = false;
      const row = restore(safe.trim(), false, true);
      body.push(row.startsWith('|') ? row : `| ${row}${/[^\\]\|$/.test(row) ? '' : ' |'}`);
      return;
    }
    if (/^\s*>/.test(line)) {
      inList = false;
      body.push(`> ${restore(safe.replace(/^[\s>]+/, ''))}`);
      return;
    }
    body.push(inList ? `  ${' '.repeat(line.search(/\S/))}${restore(safe.trim())}` : restore(safe.trim()));
  });

  let full = body.join('\n').replace(/^\n+|\s+$/g, '');
  const lead = classes.some((c) => c === 'lead' || c === 'title');
  const layout = title && (lead || (onlyHeadings && !images.length)) ? 'title' : 'content';
  if (layout === 'title' && !subtitle && full && !full.includes('\n') && !/^(\s*[-|>`#]|\d+[.)]\s)|[*$`[\\]/.test(full) && full.length <= 150) {
    subtitle = full;
    full = '';
  }
  return { layout, title, subtitle, body: full.slice(0, MAX_BODY), images, truncated: full.length > MAX_BODY };
}

const SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
/** Tabellenzeile ohne führenden Strich: gehört zu einem Block mit Trennzeile (--- | ---). */
function isTableRow(src, idx) {
  if (!src[idx].includes('|')) return false;
  let i = idx;
  while (i > 0 && src[i - 1].includes('|')) i--;
  return Boolean(src[i + 1]?.includes('|') && SEPARATOR.test(src[i + 1]));
}

// ---------- Bilder zuordnen ----------

const norm = (p) => p.normalize('NFC').toLowerCase();
const isRemote = (src) => /^(https?:)?\/\//i.test(src);

function resolvePath(base, rel) {
  const out = base ? base.split('/') : [];
  for (const part of rel.split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

/** Findet die Bilddatei zu einer Quellenangabe. files: [{ path, file }], mdPath: Pfad der Markdown-Datei. */
export function findImage(src, files, mdPath = '') {
  if (isRemote(src) || /^data:/i.test(src)) return null;
  let rel = src.replace(/^file:\/+/i, '/').replace(/\\/g, '/');
  if (!files.some((f) => norm(f.path).endsWith(norm(rel)))) rel = rel.replace(/[?#].*$/, '');
  try {
    rel = decodeURIComponent(rel);
  } catch {
    /* Prozentzeichen im Dateinamen */
  }
  const exact = norm(resolvePath(mdPath.split('/').slice(0, -1).join('/'), rel));
  const found = files.find((f) => norm(f.path) === exact);
  if (found) return found;
  // Einzeln ausgewählte Dateien haben keinen Pfad: über den Dateinamen zuordnen
  const name = norm(rel.split('/').pop());
  return files.find((f) => norm(f.path.split('/').pop()) === name) || null;
}

/**
 * Baut die KlassenLive-Folien. Jede Folie hat Platz für ein Bild, weitere Bilder kommen auf Folgefolien.
 * imageFor(quelle) liefert eine Data-URL oder ''. newId() liefert eine Folien-ID.
 */
export function buildSlides(deck, imageFor, newId) {
  const out = [];
  for (const s of deck.slides) {
    const urls = s.images.map(imageFor).filter(Boolean);
    const { layout, title, subtitle, body } = s;
    out.push({ id: newId(), type: 'text', layout, title, subtitle, body, image: urls[0] || '' });
    for (const image of urls.slice(1)) out.push({ id: newId(), type: 'text', layout: 'content', title, subtitle: '', body: '', image });
  }
  return out.slice(0, MAX_SLIDES);
}

export const imageSources = (deck) => [...new Set(deck.slides.flatMap((s) => s.images))];
export { isRemote };
