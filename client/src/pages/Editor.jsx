import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, newSlideId } from '../lib/api.js';
import { THEMES, FONT_SCALES, SLIDE_TYPES } from '../lib/themes.js';
import { defaultSlide, slideLabel, fileToDataUrl } from '../lib/slides.js';
import SlideView from '../components/SlideView.jsx';

export default function Editor() {
  const { id } = useParams();
  const nav = useNavigate();
  const [pres, setPres] = useState(null);
  const [sel, setSel] = useState(0);
  const [status, setStatus] = useState('saved'); // saved | dirty | saving | error
  const [error, setError] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const loaded = useRef(false);
  const latest = useRef(null);

  useEffect(() => {
    api(`/presentations/${id}`)
      .then((p) => {
        setPres({ title: p.title, folder: p.folder, data: p.data });
        loaded.current = true;
      })
      .catch((e) => setError(e.message));
  }, [id]);

  // Automatisch speichern (0,8 s nach der letzten Änderung)
  useEffect(() => {
    if (!pres || !loaded.current) return;
    latest.current = pres;
    if (status !== 'dirty') return;
    const t = setTimeout(async () => {
      setStatus('saving');
      try {
        await api(`/presentations/${id}`, { method: 'PUT', body: pres });
        setStatus((s) => (latest.current === pres ? 'saved' : s === 'saving' ? 'dirty' : s));
      } catch (e) {
        setStatus('error');
        setError(e.message);
      }
    }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pres]);

  useEffect(() => {
    const warn = (e) => {
      if (status === 'dirty' || status === 'saving') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [status]);

  if (error && !pres) return <div className="p-10 text-center text-red-700">{error} <Link className="underline" to="/app">Zurück</Link></div>;
  if (!pres) return <div className="p-10 text-center text-slate-500">Lädt …</div>;

  const slides = pres.data.slides;
  const slide = slides[Math.min(sel, slides.length - 1)];
  const update = (patch) => {
    setPres((p) => ({ ...p, ...patch }));
    setStatus('dirty');
  };
  const updateData = (patch) => update({ data: { ...pres.data, ...patch } });
  const setSlides = (next) => updateData({ slides: next });
  const updateSlide = (patch) => setSlides(slides.map((s) => (s.id === slide.id ? { ...s, ...patch } : s)));

  const addSlide = (type) => {
    const s = defaultSlide(type);
    const next = [...slides];
    next.splice(sel + 1, 0, s);
    setSlides(next);
    setSel(sel + 1);
    setAddOpen(false);
  };
  const duplicate = (i) => {
    const next = [...slides];
    next.splice(i + 1, 0, { ...structuredClone(slides[i]), id: newSlideId() });
    setSlides(next);
    setSel(i + 1);
  };
  const remove = (i) => {
    if (slides.length === 1) return;
    if (!window.confirm('Diese Folie löschen?')) return;
    setSlides(slides.filter((_, j) => j !== i));
    setSel(Math.max(0, i - 1));
  };
  const move = (from, to) => {
    if (from === to || to < 0 || to >= slides.length) return;
    const next = [...slides];
    const [s] = next.splice(from, 1);
    next.splice(to, 0, s);
    setSlides(next);
    setSel(to);
  };

  const saveNow = async () => {
    setStatus('saving');
    await api(`/presentations/${id}`, { method: 'PUT', body: pres });
    setStatus('saved');
  };

  return (
    <div className="h-full flex flex-col bg-slate-100">
      {/* Kopfzeile */}
      <header className="bg-white border-b border-slate-200 px-3 py-2 flex flex-wrap items-center gap-2">
        <Link to="/app" className="btn-ghost px-2" aria-label="Zur Übersicht">←</Link>
        <input aria-label="Titel" className="input max-w-xs font-semibold" value={pres.title} onChange={(e) => update({ title: e.target.value })} />
        <input aria-label="Ordner" className="input max-w-40" value={pres.folder} placeholder="Ordner" onChange={(e) => update({ folder: e.target.value })} />
        <select aria-label="Farbschema" className="input w-auto" value={pres.data.theme} onChange={(e) => updateData({ theme: e.target.value })}>
          {Object.entries(THEMES).map(([k, t]) => <option key={k} value={k}>🎨 {t.name}</option>)}
        </select>
        <select aria-label="Schriftgröße" className="input w-auto" value={pres.data.fontScale} onChange={(e) => updateData({ fontScale: Number(e.target.value) })}>
          {FONT_SCALES.map((f) => <option key={f.value} value={f.value}>Aa {f.label}</option>)}
        </select>
        <button className={`btn-secondary ${showSettings ? 'bg-slate-200' : ''}`} onClick={() => setShowSettings(!showSettings)}>⚙️ Einstellungen</button>
        <span className="text-sm text-slate-500 ml-auto" aria-live="polite">
          {status === 'saved' ? '✓ Gespeichert' : status === 'saving' ? 'Speichert …' : status === 'error' ? '⚠️ Nicht gespeichert' : 'Änderungen …'}
        </span>
        <button
          className="btn-primary"
          onClick={async () => {
            if (status !== 'saved') await saveNow();
            nav(`/app/present/${id}`);
          }}
        >
          ▶ Präsentieren
        </button>
      </header>

      {showSettings && <SettingsPanel settings={pres.data.settings} onChange={(s) => updateData({ settings: { ...pres.data.settings, ...s } })} />}

      <div className="flex-1 min-h-0 flex">
        {/* Folienliste */}
        <aside className="w-56 shrink-0 bg-white border-r border-slate-200 flex flex-col">
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {slides.map((s, i) => (
              <SlideThumb
                key={s.id}
                slide={s}
                index={i}
                active={i === sel}
                theme={pres.data.theme}
                onSelect={() => setSel(i)}
                onMove={move}
                onDuplicate={() => duplicate(i)}
                onDelete={() => remove(i)}
                canDelete={slides.length > 1}
              />
            ))}
          </div>
          <div className="p-3 border-t border-slate-200 relative">
            <button className="btn-primary w-full" onClick={() => setAddOpen(!addOpen)}>＋ Folie</button>
            {addOpen && (
              <div className="absolute bottom-16 left-3 right-3 card py-1 z-20">
                {Object.entries(SLIDE_TYPES).map(([k, t]) => (
                  <button key={k} className="w-full text-left px-4 py-2 hover:bg-slate-100 flex gap-2" onClick={() => addSlide(k)}>
                    <span>{t.icon}</span> {t.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Vorschau */}
        <main className="flex-1 min-w-0 overflow-auto p-6 flex flex-col items-center">
          <div className="w-full max-w-4xl">
            <div className="shadow-lg rounded-xl">
              <SlideView slide={slide} themeId={pres.data.theme} fontScale={pres.data.fontScale} mode="edit" result={sampleResult(slide)} />
            </div>
            <p className="text-sm text-slate-500 mt-3 text-center">
              Folie {sel + 1} von {slides.length} · {SLIDE_TYPES[slide.type]?.label}
              {SLIDE_TYPES[slide.type]?.interactive && ' · Vorschau mit Beispieldaten'}
            </p>
          </div>
        </main>

        {/* Eigenschaften */}
        <aside className="w-80 shrink-0 bg-white border-l border-slate-200 overflow-y-auto p-4">
          <SlideForm key={slide.id} slide={slide} onChange={updateSlide} />
        </aside>
      </div>
    </div>
  );
}

function sampleResult(slide) {
  switch (slide.type) {
    case 'wordcloud':
      return {
        respondents: 0,
        words: Object.fromEntries(['Ideen', 'Beispiel', 'Wortwolke', 'Begriffe', 'Klasse', 'Vorwissen', 'Mitmachen', 'Beamer'].map((w, i) => [w.toLowerCase(), { text: w, count: 8 - i }])),
      };
    case 'poll':
      return { counts: slide.options.map((_, i) => [5, 9, 3, 7, 2, 4, 6, 1][i % 8]), respondents: 0 };
    case 'ranking': {
      const n = slide.items.length;
      return { points: slide.items.map((_, i) => (n - i) * 6 + (i % 2) * 3), respondents: 0 };
    }
    case 'scale': {
      const k = slide.max - slide.min + 1;
      return {
        respondents: 0,
        statements: slide.statements.map((_, si) => {
          const counts = Array.from({ length: k }, (_, v) => Math.round(6 * Math.exp(-((v - (k - 1) * (0.55 + 0.15 * (si % 2))) ** 2) / 2)));
          const n = counts.reduce((a, b) => a + b, 0);
          const sum = counts.reduce((a, c, v) => a + c * (v + slide.min), 0);
          return { counts, n, sum };
        }),
      };
    }
    default:
      return null;
  }
}

function SlideThumb({ slide, index, active, theme, onSelect, onMove, onDuplicate, onDelete, canDelete }) {
  const [over, setOver] = useState(false);
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/slide-index', String(index));
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('text/slide-index')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onMove(Number(e.dataTransfer.getData('text/slide-index')), index);
      }}
      className={`group relative rounded-lg p-1.5 cursor-grab active:cursor-grabbing ${active ? 'bg-blue-100 ring-2 ring-blue-700' : 'hover:bg-slate-100'} ${over ? 'ring-2 ring-amber-500' : ''}`}
    >
      <button className="block w-full text-left" onClick={onSelect} aria-label={`Folie ${index + 1}: ${slideLabel(slide)}`}>
        <div className="flex items-center gap-1 text-xs font-semibold text-slate-600 mb-1">
          <span>{index + 1}</span>
          <span>{SLIDE_TYPES[slide.type]?.icon}</span>
          <span className="truncate">{slideLabel(slide)}</span>
        </div>
        <div className="pointer-events-none">
          <SlideView slide={slide} themeId={theme} mode="thumb" />
        </div>
      </button>
      <div className="absolute top-6 right-2 hidden group-hover:flex gap-1">
        <button className="bg-white/95 rounded px-1.5 text-sm shadow" title="Nach oben" onClick={() => onMove(index, index - 1)}>↑</button>
        <button className="bg-white/95 rounded px-1.5 text-sm shadow" title="Nach unten" onClick={() => onMove(index, index + 1)}>↓</button>
        <button className="bg-white/95 rounded px-1.5 text-sm shadow" title="Duplizieren" onClick={onDuplicate}>⧉</button>
        {canDelete && <button className="bg-white/95 rounded px-1.5 text-sm shadow text-red-700" title="Löschen" onClick={onDelete}>✕</button>}
      </div>
    </div>
  );
}

function SettingsPanel({ settings, onChange }) {
  const [blockText, setBlockText] = useState(settings.blocklist.join(', '));
  return (
    <div className="bg-amber-50 border-b border-amber-200 px-4 py-3 grid gap-4 md:grid-cols-3 text-sm">
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1 size-4" checked={settings.allowNicknames} onChange={(e) => onChange({ allowNicknames: e.target.checked })} />
        <span><b>Spitznamen erlauben</b><br />SuS können einen Spitznamen eingeben (für die Quiz-Bestenliste). Sonst bekommen alle einen zufälligen Tiernamen.</span>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1 size-4" checked={settings.profanityFilter} onChange={(e) => onChange({ profanityFilter: e.target.checked })} />
        <span><b>Schimpfwortfilter (DE/EN)</b><br />Unpassende Begriffe in Wortwolken und Spitznamen werden automatisch abgelehnt.</span>
      </label>
      <div>
        <label className="font-bold block mb-1" htmlFor="bl">Zusätzlich gesperrte Begriffe</label>
        <input
          id="bl"
          className="input"
          value={blockText}
          placeholder="z. B. Namen von Mitschülern, kommagetrennt"
          onChange={(e) => setBlockText(e.target.value)}
          onBlur={() => onChange({ blocklist: blockText.split(',').map((w) => w.trim()).filter(Boolean) })}
        />
      </div>
    </div>
  );
}

// ---------- Formulare je Folientyp ----------

function Field({ label, children, hint }) {
  return (
    <div className="mb-4">
      <label className="label">{label}</label>
      {children}
      {hint && <p className="text-xs text-slate-500 mt-1">{hint}</p>}
    </div>
  );
}

function ImageDrop({ value, onChange, small }) {
  const [over, setOver] = useState(false);
  const [err, setErr] = useState('');
  const inputRef = useRef(null);
  const handle = async (file) => {
    setErr('');
    try {
      onChange(await fileToDataUrl(file));
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); handle(e.dataTransfer.files[0]); }}
        onClick={() => inputRef.current?.click()}
        className={`rounded-lg border-2 border-dashed ${over ? 'border-blue-600 bg-blue-50' : 'border-slate-300'} ${small ? 'p-1' : 'p-3'} text-center text-sm text-slate-500 cursor-pointer`}
      >
        {value ? <img src={value} alt="" className={`mx-auto object-contain ${small ? 'h-10' : 'max-h-32'}`} /> : small ? '🖼️' : 'Bild hierher ziehen oder klicken'}
      </div>
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={(e) => handle(e.target.files[0])} />
      {value && !small && <button className="text-xs text-red-700 mt-1" onClick={() => onChange('')}>Bild entfernen</button>}
      {err && <p className="text-xs text-red-700 mt-1">{err}</p>}
    </div>
  );
}

function ListEditor({ items, onChange, min, max, placeholder, render }) {
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="flex gap-1 items-center">
          {render ? render(it, i) : (
            <input className="input" value={it} placeholder={`${placeholder} ${i + 1}`} onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} />
          )}
          <button className="btn-ghost px-2" disabled={items.length <= min} onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Entfernen">✕</button>
        </div>
      ))}
      {items.length < max && <button className="btn-secondary w-full text-sm" onClick={() => onChange([...items, ''])}>＋ hinzufügen</button>}
    </div>
  );
}

function SlideForm({ slide, onChange }) {
  const t = SLIDE_TYPES[slide.type];
  return (
    <div>
      <h2 className="font-bold text-lg mb-4">{t?.icon} {t?.label}</h2>
      {slide.type === 'text' && (
        <>
          <Field label="Layout">
            <div className="flex gap-2">
              {[['title', 'Titelfolie'], ['content', 'Inhalt']].map(([k, l]) => (
                <button key={k} className={`btn flex-1 border ${slide.layout === k ? 'bg-blue-700 text-white border-blue-700' : 'border-slate-300'}`} onClick={() => onChange({ layout: k })}>{l}</button>
              ))}
            </div>
          </Field>
          <Field label="Überschrift"><input className="input" value={slide.title} onChange={(e) => onChange({ title: e.target.value })} /></Field>
          <Field label="Untertitel"><input className="input" value={slide.subtitle} onChange={(e) => onChange({ subtitle: e.target.value })} /></Field>
          <Field label="Text" hint="„- “ am Zeilenanfang = Aufzählung, **fett**, *kursiv*, ### Zwischenüberschrift, | Tabelle |, Formeln mit $a^2+b^2=c^2$">
            <textarea className="input font-mono text-sm" rows={8} value={slide.body} onChange={(e) => onChange({ body: e.target.value })} />
          </Field>
          <Field label="Bild"><ImageDrop value={slide.image} onChange={(image) => onChange({ image })} /></Field>
        </>
      )}

      {slide.type === 'wordcloud' && (
        <>
          <Field label="Frage"><textarea className="input" rows={2} value={slide.question} onChange={(e) => onChange({ question: e.target.value })} /></Field>
          <Field label="Begriffe pro Person">
            <select className="input" value={slide.maxEntries} onChange={(e) => onChange({ maxEntries: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
          <Field label="Maximale Zeichenzahl pro Begriff">
            <input type="number" className="input" min={3} max={60} value={slide.maxLength} onChange={(e) => onChange({ maxLength: Number(e.target.value) })} />
          </Field>
          <p className="text-xs text-slate-500">Gleiche Begriffe werden zusammengefasst (Groß-/Kleinschreibung egal). Im Live-Modus kannst du Begriffe per Klick entfernen.</p>
        </>
      )}

      {slide.type === 'poll' && (
        <>
          <Field label="Frage / Aussage"><textarea className="input" rows={2} value={slide.question} onChange={(e) => onChange({ question: e.target.value })} /></Field>
          <Field label="Antworten (2–8)" hint="Häkchen = richtige Antwort (Quiz-Modus mit Punkten für die Bestenliste).">
            <ListEditor
              items={slide.options}
              min={2}
              max={8}
              onChange={(opts) => {
                const options = opts.map((o) => (typeof o === 'string' ? { text: o, image: '' } : o));
                onChange({ options, correct: slide.correct.filter((i) => i < options.length) });
              }}
              render={(o, i) => (
                <>
                  <input
                    type="checkbox"
                    className="size-4 shrink-0"
                    title="Richtige Antwort"
                    checked={slide.correct.includes(i)}
                    onChange={(e) => {
                      let c = e.target.checked ? [...slide.correct, i] : slide.correct.filter((x) => x !== i);
                      if (!slide.multiple && e.target.checked) c = [i];
                      onChange({ correct: c });
                    }}
                  />
                  <input className="input" value={o.text} placeholder={`Antwort ${i + 1}`} onChange={(e) => onChange({ options: slide.options.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
                  <div className="w-12 shrink-0">
                    <ImageDrop small value={o.image} onChange={(image) => onChange({ options: slide.options.map((x, j) => (j === i ? { ...x, image } : x)) })} />
                  </div>
                </>
              )}
            />
          </Field>
          <label className="flex items-center gap-2 mb-3 text-sm">
            <input type="checkbox" className="size-4" checked={slide.multiple} onChange={(e) => onChange({ multiple: e.target.checked, correct: e.target.checked ? slide.correct : slide.correct.slice(0, 1) })} />
            Mehrfachauswahl erlauben
          </label>
          <Field label="Diagramm">
            <div className="flex gap-2">
              {[['bar', 'Balken'], ['pie', 'Torte']].map(([k, l]) => (
                <button key={k} className={`btn flex-1 border ${slide.chart === k ? 'bg-blue-700 text-white border-blue-700' : 'border-slate-300'}`} onClick={() => onChange({ chart: k })}>{l}</button>
              ))}
            </div>
          </Field>
        </>
      )}

      {slide.type === 'ranking' && (
        <>
          <Field label="Frage"><textarea className="input" rows={2} value={slide.question} onChange={(e) => onChange({ question: e.target.value })} /></Field>
          <Field label="Elemente (2–6)" hint="Platz 1 bekommt die meisten Punkte (bei 3 Elementen: 3, 2, 1).">
            <ListEditor items={slide.items} min={2} max={6} placeholder="Element" onChange={(items) => onChange({ items })} />
          </Field>
        </>
      )}

      {slide.type === 'scale' && (
        <>
          <Field label="Frage"><textarea className="input" rows={2} value={slide.question} onChange={(e) => onChange({ question: e.target.value })} /></Field>
          <Field label="Aussagen (1–5)"><ListEditor items={slide.statements} min={1} max={5} placeholder="Aussage" onChange={(statements) => onChange({ statements })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Von">
              <select className="input" value={slide.min} onChange={(e) => onChange({ min: Number(e.target.value) })}>
                {[0, 1].map((n) => <option key={n}>{n}</option>)}
              </select>
            </Field>
            <Field label="Bis">
              <select className="input" value={slide.max} onChange={(e) => onChange({ max: Number(e.target.value) })}>
                {[3, 4, 5, 6, 7, 10].map((n) => <option key={n}>{n}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Beschriftung links"><input className="input" value={slide.minLabel} onChange={(e) => onChange({ minLabel: e.target.value })} /></Field>
          <Field label="Beschriftung rechts"><input className="input" value={slide.maxLabel} onChange={(e) => onChange({ maxLabel: e.target.value })} /></Field>
        </>
      )}

      {slide.type === 'leaderboard' && (
        <>
          <Field label="Überschrift"><input className="input" value={slide.title} onChange={(e) => onChange({ title: e.target.value })} /></Field>
          <p className="text-sm text-slate-600">Zeigt die 10 besten Teilnehmenden. Punkte gibt es für richtige Antworten bei Abstimmungen mit markierter Lösung (100 Punkte + bis zu 50 Bonuspunkte für schnelle Antworten).</p>
        </>
      )}
    </div>
  );
}
