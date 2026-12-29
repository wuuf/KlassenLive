import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import LegalLinks from './LegalLinks.jsx';

/** Betreiberangaben vom Server. undefined = lädt, null = nicht eingetragen oder nicht erreichbar. */
export function useOperator() {
  const [operator, setOperator] = useState();
  useEffect(() => {
    api('/config').then((c) => setOperator(c.operator ?? null)).catch(() => setOperator(null));
  }, []);
  return operator;
}

export function OperatorAddress({ operator }) {
  if (operator === undefined) return <p>Lädt …</p>;
  if (!operator) return <p role="alert">Die Angaben zum Betreiber sind gerade nicht verfügbar.</p>;
  return (
    <address className="not-italic">
      {[operator.name, ...operator.address].map((l) => <div key={l}>{l}</div>)}
      {operator.email && <div className="mt-2">E-Mail: <a className="text-blue-700 underline break-all" href={`mailto:${operator.email}`}>{operator.email}</a></div>}
    </address>
  );
}

export function Section({ title, children }) {
  return (
    <section className="mt-7">
      <h2 className="text-lg font-bold mb-2 text-slate-900">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export default function LegalPage({ title, children }) {
  useEffect(() => {
    const old = document.title;
    document.title = `${title} – KlassenLive`;
    return () => { document.title = old; };
  }, [title]);
  return (
    <div className="max-w-2xl mx-auto px-6 py-10 text-slate-700 leading-relaxed">
      <Link to="/" className="text-blue-700 underline">← Zur Startseite</Link>
      <h1 className="text-2xl font-bold mt-4 text-slate-900">{title}</h1>
      {children}
      <footer className="mt-10 pt-4 border-t border-slate-200 text-sm space-x-4"><LegalLinks /></footer>
    </div>
  );
}
