import { useEffect, useRef, useState } from 'react';
import { api, newSlideId } from '../lib/api.js';
import { fileToDataUrl } from '../lib/slides.js';
import { parseMarp, buildSlides, findImage, imageSources, isRemote, MAX_SLIDES } from '../lib/marp.js';
import SlideView from './SlideView.jsx';

const MD = /\.(md|markdown|mdown|marp)$/i;
const IMG = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const MIME = { svg: 'image/svg+xml', jpg: 'image/jpeg' };
const MAX_TOTAL = 8_000_000; // Zeichen aller Bilder zusammen, damit das Speichern auf Shared Hosting klappt
const MAX_IMAGE = 2_000_000;

/** Dateien aus einem Drop lesen, Ordner werden durchsucht. */
async function droppedFiles(dt) {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...dt.files].map((file) => ({ path: file.name, file }));
  const out = [];
  const walk = async (entry, prefix) => {
    const path = prefix + entry.name;
    if (entry.isFile) out.push({ path, file: await new Promise((ok, no) => entry.file(ok, no)) });
    else if (!/^(\.|node_modules$)/.test(entry.name)) {
      const reader = entry.createReader();
      for (;;) {
        const batch = await new Promise((ok, no) => reader.readEntries(ok, no));
        if (!batch.length) break;
        for (const e of batch) await walk(e, `${path}/`);
      }
    }
  };
  for (const e of entries) await walk(e, '');
  return out;
}

async function readText(file) {
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf); // ältere Windows-Editoren
  }
}

/** Manche Browser liefern bei Dateien aus Ordnern keinen MIME-Typ. */
function typed(file) {
  if (file.type.startsWith('image/')) return file;
  const ext = file.name.split('.').pop().toLowerCase();
  return new File([file], file.name, { type: MIME[ext] || `image/${ext}` });
}

/** Alle Bilder eines Decks laden: { images: Map(quelle → Data-URL), missing, remote, failed } */
async function loadImages(deck, files, mdPath) {
  const res = { images: new Map(), missing: [], remote: [], failed: [] };
  const found = [];
  for (const src of imageSources(deck)) {
    if (/^data:/i.test(src)) {
      if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/.test(src) && src.length <= MAX_IMAGE) res.images.set(src, src);
      else res.failed.push('eingebettetes Bild');
    } else if (isRemote(src)) res.remote.push(src);
    else {
      const hit = findImage(src, files, mdPath);
      if (hit) found.push([src, typed(hit.file)]);
      else res.missing.push(src);
    }
  }
  const uses = (src) => deck.slides.reduce((n, s) => n + s.images.filter((i) => i === src).length, 0);
  const total = () => [...res.images].reduce((n, [src, url]) => n + url.length * uses(src), 0);
  const convert = async (...opts) => {
    res.failed = res.failed.filter((f) => f === 'eingebettetes Bild');
    for (const [src, file] of found) {
      try {
        res.images.set(src, await fileToDataUrl(file, ...opts));
      } catch {
        res.images.delete(src);
        res.failed.push(src);
      }
    }
  };
  await convert();
  if (total() > MAX_TOTAL) await convert(1100, true);
  res.tooBig = total() > MAX_TOTAL * 1.5;
  return res;
}

export default function ImportDialog({ folders, defaultFolder, onClose, onCreated }) {
  const [files, setFiles] = useState([]); // [{ path, file }]
  const [mdPath, setMdPath] = useState('');
  const [result, setResult] = useState(null);
  const [title, setTitle] = useState('');
  const [folder, setFolder] = useState(defaultFolder);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef(null);
  const dirInput = useRef(null);
  const titled = useRef(''); // Datei, deren Titel schon übernommen wurde

  const decks = files.filter((f) => MD.test(f.path));

  const add = (list) => {
    setError('');
    const usable = list.filter((f) => MD.test(f.path) || IMG.test(f.path));
    if (!usable.length) {
      const exported = list.some((f) => /\.(pdf|pptx?|html?)$/i.test(f.path));
      setError(exported
        ? 'PDF, PowerPoint und HTML lassen sich nicht importieren. Bitte wähle die Markdown-Datei (.md), aus der du sie in Marp erzeugt hast.'
        : 'Keine passende Datei gefunden. Bitte wähle eine Markdown-Datei (.md) und bei Bedarf die Bilder dazu.');
      return;
    }
    const paths = new Set(usable.map((f) => f.path));
    // Kommt eine einzeln gewählte Datei später mit ihrem Ordner noch einmal, ersetzt sie die erste Auswahl
    const names = new Set(usable.map((f) => f.path.split('/').pop()));
    const next = [...files.filter((f) => !paths.has(f.path) && !names.has(f.path)), ...usable];
    const newDeck = usable.find((f) => MD.test(f.path));
    setFiles(next);
    if (newDeck) {
      titled.current = '';
      setMdPath(newDeck.path);
    } else if (!mdPath) setError('Die Bilder sind vorgemerkt. Es fehlt noch die Markdown-Datei (.md).');
  };

  useEffect(() => {
    const md = files.find((f) => f.path === mdPath);
    if (!md) return undefined;
    let stale = false;
    setBusy(true);
    (async () => {
      try {
        const deck = parseMarp(await readText(md.file));
        if (!deck.slides.length) throw new Error('In dieser Datei wurden keine Folien gefunden.');
        const loaded = await loadImages(deck, files, md.path);
        if (stale) return;
        const all = buildSlides(deck, (src) => loaded.images.get(src) || '', newSlideId);
        setResult({ ...loaded, deck, slides: all });
        if (titled.current !== mdPath) {
          titled.current = mdPath;
          setTitle(deck.title || md.path.split('/').pop().replace(MD, ''));
        }
      } catch (e) {
        if (!stale) {
          setResult(null);
          setError(e.message);
        }
      }
      if (!stale) setBusy(false);
    })();
    return () => { stale = true; };
  }, [files, mdPath]);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    let created = null;
    try {
      created = await api('/presentations', { method: 'POST', body: { title, folder, template: 'leer' } });
      const data = { ...created.data, theme: result.deck.theme, slides: result.slides };
      const saved = await api(`/presentations/${created.id}`, { method: 'PUT', body: { data } });
      if (saved.data.slides.length !== result.slides.length) throw new Error('Die Präsentation ist für den Server zu groß. Bitte verkleinere die Bilder.');
      onCreated(saved);
    } catch (err) {
      // Keine leere Präsentation zurücklassen
      if (created) await api(`/presentations/${created.id}`, { method: 'DELETE' }).catch(() => {});
      setError(err.message);
      setBusy(false);
    }
  };

  const picked = (e) => {
    const list = [...e.target.files].map((file) => ({ path: file.webkitRelativePath || file.name, file }));
    e.target.value = '';
    if (list.length) add(list);
  };

  const hints = result && [
    result.missing.length > 0 && `Bilder nicht gefunden: ${result.missing.join(', ')}. Füge sie hier hinzu oder wähle gleich den ganzen Ordner.`,
    result.remote.length > 0 && `Bilder aus dem Internet werden aus Datenschutzgründen nicht geladen: ${result.remote.join(', ')}. Speichere sie und füge sie im Editor ein.`,
    result.failed.length > 0 && `Bilder nicht lesbar oder zu groß: ${result.failed.join(', ')}.`,
    result.tooBig && 'Die Bilder sind zusammen zu groß. Bitte verkleinere sie oder teile die Präsentation auf.',
    result.deck.notes > 0 && 'Sprechernotizen werden nicht übernommen.',
    result.deck.truncated > 0 && 'Sehr lange Texte wurden gekürzt.',
    result.slides.length >= MAX_SLIDES && `Eine Präsentation hat höchstens ${MAX_SLIDES} Folien. Weitere Folien fehlen.`,
  ].filter(Boolean);

  return (
    <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50" role="dialog" aria-modal="true" aria-labelledby="import-title">
      <form className="card w-full max-w-3xl p-6 max-h-full overflow-auto" onSubmit={save}>
        <h2 id="import-title" className="text-xl font-bold mb-1">Präsentation importieren</h2>
        <p className="text-slate-600 text-sm mb-4">Aus Marp oder einer anderen Markdown-Datei (.md). Wähle die Bilder mit aus oder nimm gleich den ganzen Ordner.</p>

        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setOver(false);
            try {
              add(await droppedFiles(e.dataTransfer));
            } catch {
              setError('Die Dateien konnten nicht gelesen werden.');
            }
          }}
          className={`rounded-xl border-2 border-dashed p-5 text-center mb-4 ${over ? 'border-blue-600 bg-blue-50' : 'border-slate-300'}`}
        >
          <p className="text-slate-600 mb-3">{result ? 'Weitere Bilder oder eine andere Datei hierher ziehen' : 'Datei oder Ordner hierher ziehen'}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-secondary" onClick={() => fileInput.current.click()}>Dateien wählen</button>
            <button type="button" className="btn-secondary" onClick={() => dirInput.current.click()}>Ordner wählen</button>
          </div>
          <input ref={fileInput} type="file" multiple hidden aria-label="Dateien" accept=".md,.markdown,.mdown,.marp,text/markdown,image/*" onChange={picked} />
          <input ref={dirInput} type="file" webkitdirectory="" hidden aria-label="Ordner" onChange={picked} />
        </div>

        {decks.length > 1 && (
          <div className="mb-4">
            <label className="label" htmlFor="im">Datei</label>
            <select id="im" className="input" value={mdPath} onChange={(e) => setMdPath(e.target.value)}>
              {decks.map((d) => <option key={d.path} value={d.path}>{d.path}</option>)}
            </select>
          </div>
        )}

        {result && (
          <>
            <div className="grid sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="label" htmlFor="it">Titel</label>
                <input id="it" className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="if">Ordner (Fach / Klasse)</label>
                <input id="if" className="input" list="import-folders" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="z. B. Mathe 6b" />
                <datalist id="import-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
              </div>
            </div>
            {hints.length > 0 && (
              <ul className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 mb-4 text-sm space-y-1 break-words">
                {hints.map((h) => <li key={h}>{h}</li>)}
              </ul>
            )}
            <p className="label">Vorschau: {result.slides.length} {result.slides.length === 1 ? 'Folie' : 'Folien'}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5 max-h-80 overflow-auto rounded-lg bg-slate-100 p-3">
              {result.slides.map((s) => <div key={s.id} className="pointer-events-none"><SlideView slide={s} themeId={result.deck.theme} mode="thumb" /></div>)}
            </div>
          </>
        )}

        {error && <p className="text-red-700 text-sm mb-3" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Abbrechen</button>
          <button className="btn-primary" disabled={busy || !result || result.tooBig}>{busy ? 'Einen Moment …' : 'Importieren'}</button>
        </div>
      </form>
    </div>
  );
}
