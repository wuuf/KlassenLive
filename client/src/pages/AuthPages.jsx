import { useState } from 'react';
import { Link, useLocation, useNavigate, Navigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../App.jsx';
import LegalLinks from '../components/LegalLinks.jsx';

function Shell({ title, children, footer }) {
  return (
    <div className="min-h-full flex items-center justify-center px-4 py-10 bg-slate-100">
      <div className="w-full max-w-md">
        <Link to="/" className="flex items-center justify-center gap-2 mb-6 text-blue-800 font-extrabold text-2xl">📊 KlassenLive</Link>
        <div className="card p-7">
          <h1 className="text-xl font-bold mb-5">{title}</h1>
          {children}
        </div>
        <div className="text-center text-sm text-slate-600 mt-4">{footer}</div>
        <div className="text-center text-sm text-slate-600 mt-6 space-x-4"><LegalLinks /></div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { teacher, setTeacher, registrationOpen } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (teacher) return <Navigate to={loc.state?.from || '/app'} replace />;
  return (
    <Shell title="Anmelden als Lehrkraft" footer={registrationOpen
      ? <>Noch kein Konto? <Link className="text-blue-700 underline" to="/registrieren">Registrieren</Link><br />Passwort vergessen? Die Administration deiner Schule hilft dir weiter.</>
      : 'Noch kein Konto oder Passwort vergessen? Die Administration deiner Schule hilft dir weiter.'}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            const r = await api('/auth/login', { method: 'POST', body: { email, password } });
            setTeacher(r.teacher);
            nav(loc.state?.from || '/app', { replace: true });
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div>
          <label className="label" htmlFor="email">E-Mail</label>
          <input id="email" type="email" className="input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="pw">Passwort</label>
          <input id="pw" type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {error && <p className="text-red-700 text-sm" role="alert">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>Anmelden</button>
      </form>
    </Shell>
  );
}

export function RegisterPage() {
  const { teacher, setTeacher, registrationNeedsCode, registrationOpen } = useAuth();
  const nav = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', registrationCode: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (teacher) return <Navigate to="/app" replace />;
  if (!registrationOpen)
    return (
      <Shell title="Registrierung geschlossen" footer={<Link className="text-blue-700 underline" to="/login">Zur Anmeldung</Link>}>
        <p className="text-slate-700">Neue Konten legt die Administration deiner Schule an. Bitte wende dich dorthin.</p>
      </Shell>
    );
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <Shell title="Konto für Lehrkräfte anlegen" footer={<>Schon registriert? <Link className="text-blue-700 underline" to="/login">Anmelden</Link></>}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            const r = await api('/auth/register', { method: 'POST', body: form });
            setTeacher(r.teacher);
            nav('/app', { replace: true });
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div>
          <label className="label" htmlFor="name">Name (sehen nur du und die Administration)</label>
          <input id="name" className="input" value={form.name} onChange={set('name')} placeholder="z. B. Frau Müller" required />
        </div>
        <div>
          <label className="label" htmlFor="email">E-Mail</label>
          <input id="email" type="email" className="input" autoComplete="email" value={form.email} onChange={set('email')} required />
        </div>
        <div>
          <label className="label" htmlFor="pw">Passwort (mind. 8 Zeichen)</label>
          <input id="pw" type="password" className="input" autoComplete="new-password" minLength={8} value={form.password} onChange={set('password')} required />
        </div>
        {registrationNeedsCode && (
          <div>
            <label className="label" htmlFor="rc">Registrierungscode der Schule</label>
            <input id="rc" className="input" value={form.registrationCode} onChange={set('registrationCode')} required />
          </div>
        )}
        {error && <p className="text-red-700 text-sm" role="alert">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>Konto anlegen</button>
      </form>
    </Shell>
  );
}
