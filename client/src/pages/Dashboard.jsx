import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, fmtDate, getConfig, formatCode } from '../lib/api.js';
import { useAuth } from '../App.jsx';
import SlideView from '../components/SlideView.jsx';

const TEMPLATE_INFO = {
  leer: { icon: '📄', text: 'Mit einer leeren Titelfolie starten' },
  stimmungsbarometer: { icon: '🌤️', text: 'Stimmung und Energie der Klasse erfassen' },
  vorwissen: { icon: '🧠', text: 'Wortwolke und Skala zum Einstieg' },
  exitticket: { icon: '🎟️', text: 'Rückblick am Ende der Stunde' },
  quiz: { icon: '🏁', text: 'Quizfragen mit Bestenliste' },
};

export default function Dashboard() {
  const { teacher, logout } = useAuth();
  const nav = useNavigate();
  const [tab, setTab] = useState('presentations');
  const [items, setItems] = useState(null);
  const [sessions, setSessions] = useState(null);
  const [folder, setFolder] = useState('__all');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const load = () => {
    api('/presentations').then(setItems).catch((e) => setError(e.message));
    api('/sessions').then(setSessions).catch(() => {});
  };
  useEffect(load, []);

  const folders = useMemo(() => [...new Set((items || []).map((p) => p.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')), [items]);
  const visible = (items || []).filter((p) => folder === '__all' || (folder === '__none' ? !p.folder : p.folder === folder));

  const act = async (fn) => {
    setError('');
    try {
      await fn();
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="min-h-full">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center gap-4">
          <Link to="/app" className="font-extrabold text-blue-800 text-xl">📊 KlassenLive</Link>
          <nav className="flex gap-1 ml-4">
            <button className={`btn-ghost ${tab === 'presentations' ? 'bg-slate-200' : ''}`} onClick={() => setTab('presentations')}>Präsentationen</button>
            <button className={`btn-ghost ${tab === 'results' ? 'bg-slate-200' : ''}`} onClick={() => setTab('results')}>Ergebnisse</button>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-slate-600 hidden sm:inline">{teacher.name}</span>
            <button className="btn-ghost" onClick={logout}>Abmelden</button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8">
        {error && <div className="mb-4 rounded-lg bg-red-50 text-red-800 px-4 py-3" role="alert">{error}</div>}

        {tab === 'presentations' && (
          <>
            <div className="flex flex-wrap items-center gap-3 mb-6">
              <h1 className="text-2xl font-bold mr-auto">Meine Präsentationen</h1>
              <button className="btn-primary" onClick={() => setCreating(true)}>＋ Neue Präsentation</button>
            </div>

            {folders.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-6" role="tablist" aria-label="Ordner">
                {[['__all', 'Alle'], ...folders.map((f) => [f, `📁 ${f}`]), ['__none', 'Ohne Ordner']].map(([k, label]) => (
                  <button key={k} onClick={() => setFolder(k)} className={`rounded-full px-3 py-1 text-sm font-semibold border ${folder === k ? 'bg-blue-700 text-white border-blue-700' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'}`}>
                    {label}
                  </button>
                ))}
              </div>
            )}

            {items === null ? (
              <p className="text-slate-500">Lädt …</p>
            ) : visible.length === 0 ? (
              <div className="card p-10 text-center text-slate-600">
                <p className="text-lg font-semibold mb-2">Noch keine Präsentation{folder !== '__all' ? ' in diesem Ordner' : ''}.</p>
                <p className="mb-4">Starte mit einer Vorlage wie „Exit-Ticket“ oder „Vorwissen abfragen“.</p>
                <button className="btn-primary" onClick={() => setCreating(true)}>Präsentation anlegen</button>
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {visible.map((p) => (
                  <PresentationCard key={p.id} p={p} folders={folders} onAction={act} onOpen={() => nav(`/app/edit/${p.id}`)} />
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'results' && <ResultsList sessions={sessions} onDelete={(id) => act(() => api(`/sessions/${id}`, { method: 'DELETE' }))} />}
      </main>

      {creating && <CreateDialog folders={folders} defaultFolder={folder.startsWith('__') ? '' : folder} onClose={() => setCreating(false)} onCreated={(p) => nav(`/app/edit/${p.id}`)} />}
    </div>
  );
}

function PresentationCard({ p, folders, onAction, onOpen }) {
  const [menu, setMenu] = useState(false);
  return (
    <div className="card overflow-hidden flex flex-col">
      <button onClick={onOpen} className="block bg-slate-100 p-3" aria-label={`${p.title} bearbeiten`}>
        <div className="pointer-events-none">
          <SlideView slide={p.firstSlide} themeId={p.theme} mode="thumb" />
        </div>
      </button>
      <div className="p-4 flex-1 flex flex-col">
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <h2 className="font-bold truncate" title={p.title}>{p.title}</h2>
            <p className="text-sm text-slate-500">
              {p.folder ? `📁 ${p.folder} · ` : ''}{p.slideCount} {p.slideCount === 1 ? 'Folie' : 'Folien'} · {fmtDate(p.updatedAt)}
            </p>
          </div>
          <div className="relative">
            <button className="btn-ghost px-2 py-1" onClick={() => setMenu(!menu)} aria-label="Weitere Aktionen">⋯</button>
            {menu && (
              <div className="absolute right-0 top-9 z-10 w-52 card py-1 text-sm" onMouseLeave={() => setMenu(false)}>
                <button className="w-full text-left px-4 py-2 hover:bg-slate-100" onClick={() => { setMenu(false); onAction(() => api(`/presentations/${p.id}/duplicate`, { method: 'POST', body: {} })); }}>Duplizieren</button>
                <button
                  className="w-full text-left px-4 py-2 hover:bg-slate-100"
                  onClick={() => {
                    setMenu(false);
                    const f = window.prompt(`Ordner für „${p.title}“ (leer = ohne Ordner)${folders.length ? `\nVorhanden: ${folders.join(', ')}` : ''}`, p.folder);
                    if (f !== null) onAction(() => api(`/presentations/${p.id}`, { method: 'PUT', body: { folder: f } }));
                  }}
                >
                  In Ordner verschieben …
                </button>
                <button
                  className="w-full text-left px-4 py-2 hover:bg-red-50 text-red-700"
                  onClick={() => {
                    setMenu(false);
                    if (window.confirm(`„${p.title}“ wirklich löschen? Das kann nicht rückgängig gemacht werden.`))
                      onAction(() => api(`/presentations/${p.id}`, { method: 'DELETE' }));
                  }}
                >
                  Löschen
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="flex gap-2 mt-4">
          <Link to={`/app/edit/${p.id}`} className="btn-secondary flex-1">Bearbeiten</Link>
          <Link to={`/app/present/${p.id}`} className="btn-primary flex-1">{p.liveCode ? `Live · ${formatCode(p.liveCode)}` : '▶ Präsentieren'}</Link>
        </div>
      </div>
    </div>
  );
}

function CreateDialog({ folders, defaultFolder, onClose, onCreated }) {
  const [templates, setTemplates] = useState([]);
  const [template, setTemplate] = useState('leer');
  const [title, setTitle] = useState('');
  const [folder, setFolder] = useState(defaultFolder);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    getConfig().then((c) => setTemplates(c.templates));
  }, []);
  return (
    <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50" role="dialog" aria-modal="true" aria-labelledby="create-title">
      <form
        className="card w-full max-w-2xl p-6 max-h-full overflow-auto"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            onCreated(await api('/presentations', { method: 'POST', body: { title, folder, template } }));
          } catch (err) {
            setError(err.message);
            setBusy(false);
          }
        }}
      >
        <h2 id="create-title" className="text-xl font-bold mb-4">Neue Präsentation</h2>
        <div className="grid sm:grid-cols-2 gap-4 mb-5">
          <div>
            <label className="label" htmlFor="t">Titel</label>
            <input id="t" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Bruchrechnung 6b" autoFocus />
          </div>
          <div>
            <label className="label" htmlFor="f">Ordner (Fach / Klasse)</label>
            <input id="f" className="input" list="folders" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="z. B. Mathe 6b" />
            <datalist id="folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
          </div>
        </div>
        <p className="label">Vorlage</p>
        <div className="grid sm:grid-cols-3 gap-3 mb-6">
          {templates.map((t) => (
            <button type="button" key={t.key} onClick={() => setTemplate(t.key)} className={`text-left rounded-xl border-2 p-3 transition ${template === t.key ? 'border-blue-700 bg-blue-50' : 'border-slate-200 hover:border-slate-400'}`}>
              <div className="text-2xl">{TEMPLATE_INFO[t.key]?.icon || '📄'}</div>
              <div className="font-bold mt-1">{t.title === 'Neue Präsentation' ? 'Leer' : t.title}</div>
              <div className="text-xs text-slate-600">{TEMPLATE_INFO[t.key]?.text}</div>
            </button>
          ))}
        </div>
        {error && <p className="text-red-700 text-sm mb-3">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Abbrechen</button>
          <button className="btn-primary" disabled={busy}>Anlegen</button>
        </div>
      </form>
    </div>
  );
}

function ResultsList({ sessions, onDelete }) {
  return (
    <>
      <h1 className="text-2xl font-bold mb-2">Ergebnisse</h1>
      <p className="text-slate-600 mb-6">Jede Live-Sitzung wird mit ihren zusammengefassten Ergebnissen gespeichert. Du kannst sie als PDF exportieren oder löschen.</p>
      {sessions === null ? (
        <p className="text-slate-500">Lädt …</p>
      ) : sessions.length === 0 ? (
        <div className="card p-10 text-center text-slate-600">Noch keine Sitzungen. Starte eine Präsentation, um Ergebnisse zu sammeln.</div>
      ) : (
        <div className="card divide-y divide-slate-200">
          {sessions.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
              <div className="flex-1 min-w-48">
                <div className="font-semibold">{s.title}</div>
                <div className="text-sm text-slate-500">
                  {fmtDate(s.startedAt)} · {s.participants} Teilnehmende · {s.endedAt ? 'beendet' : <span className="text-green-700 font-semibold">läuft</span>}
                </div>
              </div>
              <Link className="btn-secondary" to={`/app/results/${s.id}`}>Ansehen &amp; PDF</Link>
              {s.endedAt && (
                <button className="btn-ghost text-red-700" onClick={() => window.confirm('Ergebnisse dieser Sitzung endgültig löschen?') && onDelete(s.id)}>Löschen</button>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
