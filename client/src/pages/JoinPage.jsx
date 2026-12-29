import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import LegalLinks from '../components/LegalLinks.jsx';

export default function JoinPage() {
  const [code, setCode] = useState('');
  const nav = useNavigate();
  const digits = code.replace(/\D/g, '').slice(0, 6);
  const shown = digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits;
  return (
    <div className="min-h-full flex flex-col bg-gradient-to-b from-blue-700 to-blue-900 text-white">
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-10">
        <div className="text-center mb-8">
          <div className="text-5xl mb-3" aria-hidden>📊</div>
          <h1 className="text-3xl font-extrabold tracking-tight">KlassenLive</h1>
          <p className="text-blue-100 mt-1">Mitmachen im Unterricht – ohne Anmeldung.</p>
        </div>
        <form
          className="w-full max-w-sm bg-white text-slate-900 rounded-2xl p-6 shadow-xl"
          onSubmit={(e) => {
            e.preventDefault();
            if (digits.length === 6) nav(`/j/${digits}`);
          }}
        >
          <label htmlFor="code" className="block text-center font-semibold text-slate-700 mb-3">
            Gib den Code von der Tafel ein
          </label>
          <input
            id="code"
            autoFocus
            inputMode="numeric"
            autoComplete="off"
            placeholder="123 456"
            value={shown}
            onChange={(e) => setCode(e.target.value)}
            className="w-full text-center text-4xl font-bold tracking-[0.2em] rounded-xl border-2 border-slate-300 py-4 focus:border-blue-600 focus:outline-none"
          />
          <button type="submit" disabled={digits.length !== 6} className="btn-primary w-full mt-4 py-4 text-lg">
            Beitreten
          </button>
        </form>
      </main>
      <footer className="text-center text-sm text-blue-200 pb-6 space-x-4">
        <Link to="/login" className="underline">Für Lehrkräfte</Link>
        <LegalLinks />
      </footer>
    </div>
  );
}
