import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, fmtDate } from '../lib/api.js';
import { SLIDE_TYPES } from '../lib/themes.js';
import SlideView from '../components/SlideView.jsx';

// Export: alle Folien mit finalen Diagrammen, je eine Seite (A4 quer) → "Als PDF speichern" im Druckdialog.
export default function ResultsPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [onlyInteractive, setOnlyInteractive] = useState(false);

  useEffect(() => {
    api(`/sessions/${id}`).then(setData).catch((e) => setError(e.message));
  }, [id]);

  useEffect(() => {
    if (data && params.get('print') === '1') {
      // Wortwolken brauchen einen Moment für das Layout.
      const t = setTimeout(() => window.print(), 1200);
      return () => clearTimeout(t);
    }
  }, [data, params]);

  useEffect(() => {
    if (data) document.title = `${data.title} – Ergebnisse ${new Date(data.startedAt).toLocaleDateString('de-DE')}`;
  }, [data]);

  if (error) return <div className="p-10 text-center text-red-700">{error} <Link className="underline" to="/app">Zurück</Link></div>;
  if (!data) return <div className="p-10 text-center text-slate-500">Lädt …</div>;

  const slides = data.slides.filter((s) => !onlyInteractive || SLIDE_TYPES[s.type]?.interactive);

  return (
    <div className="bg-slate-100 min-h-full print:bg-white">
      <div className="no-print sticky top-0 z-10 bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center gap-3">
        <Link to="/app" className="btn-ghost">← Übersicht</Link>
        <div className="flex-1 min-w-0">
          <div className="font-bold truncate">{data.title}</div>
          <div className="text-sm text-slate-500">{fmtDate(data.startedAt)} · {data.participants} Teilnehmende{data.endedAt ? '' : ' · läuft noch'}</div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" checked={onlyInteractive} onChange={(e) => setOnlyInteractive(e.target.checked)} />
          Nur interaktive Folien
        </label>
        <button className="btn-primary" onClick={() => window.print()}>⬇ Als PDF speichern</button>
      </div>
      <p className="no-print text-center text-sm text-slate-500 mt-3">Im Druckdialog „Als PDF speichern“ wählen. Hintergrundgrafiken sollten aktiviert sein.</p>

      <div className="max-w-5xl mx-auto p-4 space-y-6 print:p-0 print:space-y-0 print:max-w-none">
        <section className="print-page card p-10 print:border-0 print:shadow-none print:rounded-none flex flex-col justify-center" style={{ minHeight: '60vh' }}>
          <p className="text-slate-500 uppercase tracking-wide text-sm font-semibold">Ergebnisse</p>
          <h1 className="text-4xl font-extrabold mt-2">{data.title}</h1>
          <p className="text-lg text-slate-600 mt-3">{fmtDate(data.startedAt)} · {data.participants} Teilnehmende · {slides.length} Folien</p>
          <p className="text-sm text-slate-500 mt-8">Alle Ergebnisse sind anonym und zusammengefasst. Erstellt mit KlassenLive.</p>
        </section>
        {slides.map((s) => (
          <section key={s.id} className="print-page">
            <div className="shadow print:shadow-none rounded-xl overflow-hidden">
              <SlideView slide={s} themeId={data.theme} fontScale={data.fontScale} result={data.results[s.id]} state={{ revealed: true }} mode="print" leaderboard={[]} />
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
