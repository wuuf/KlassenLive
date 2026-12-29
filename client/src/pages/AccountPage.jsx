import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../App.jsx';
import AppHeader from '../components/AppHeader.jsx';
import LegalLinks from '../components/LegalLinks.jsx';

export default function AccountPage() {
  const { teacher } = useAuth();
  return (
    <div className="min-h-full">
      <AppHeader active="account" />
      <main className="max-w-xl mx-auto px-4 py-8 space-y-6">
        <h1 className="text-2xl font-bold">Mein Konto</h1>
        {teacher.mustChangePassword ? (
          <div className="rounded-lg bg-amber-50 text-amber-900 border border-amber-200 px-4 py-3">
            Du bist mit einem vorläufigen Passwort angemeldet. Lege jetzt dein eigenes Passwort fest, danach kannst du loslegen.
          </div>
        ) : (
          <NameForm />
        )}
        <PasswordForm />
      </main>
      <footer className="text-center text-sm text-slate-600 pb-6 space-x-4"><LegalLinks /></footer>
    </div>
  );
}

function NameForm() {
  const { teacher, setTeacher } = useAuth();
  const [name, setName] = useState(teacher.name);
  const [msg, setMsg] = useState(null);
  return (
    <form
      className="card p-6 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          const r = await api('/auth/account', { method: 'PUT', body: { name } });
          setTeacher(r.teacher);
          setMsg({ ok: true, text: 'Gespeichert.' });
        } catch (err) {
          setMsg({ text: err.message });
        }
      }}
    >
      <div>
        <label className="label" htmlFor="name">Name</label>
        <input id="name" className="input" value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setMsg(null); }} required />
      </div>
      <div>
        <p className="label">E-Mail</p>
        <p className="text-slate-700">{teacher.email}</p>
        <p className="text-sm text-slate-500">{teacher.role === 'admin' ? 'Ändern kannst du sie in der Nutzerverwaltung.' : 'Ändern kann sie nur die Administration.'}</p>
      </div>
      <Message msg={msg} />
      <button className="btn-primary" disabled={!name.trim() || name === teacher.name}>Speichern</button>
    </form>
  );
}

function PasswordForm() {
  const { teacher, setTeacher } = useAuth();
  const nav = useNavigate();
  const empty = { currentPassword: '', newPassword: '', repeat: '' };
  const [form, setForm] = useState(empty);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (key, label, autoComplete, minLength) => (
    <div>
      <label className="label" htmlFor={key}>{label}</label>
      <input id={key} type="password" className="input" autoComplete={autoComplete} minLength={minLength} value={form[key]} onChange={(e) => { setForm({ ...form, [key]: e.target.value }); setMsg(null); }} required />
    </div>
  );
  return (
    <form
      className="card p-6 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (form.newPassword !== form.repeat) return setMsg({ text: 'Die beiden neuen Passwörter stimmen nicht überein.' });
        setBusy(true);
        try {
          const first = teacher.mustChangePassword;
          const r = await api('/auth/password', { method: 'POST', body: { currentPassword: form.currentPassword, newPassword: form.newPassword } });
          setTeacher(r.teacher);
          setForm(empty);
          setMsg({ ok: true, text: 'Passwort geändert. Andere Geräte wurden abgemeldet.' });
          if (first) nav('/app', { replace: true });
        } catch (err) {
          setMsg({ text: err.message });
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="font-bold text-lg">Passwort ändern</h2>
      {field('currentPassword', teacher.mustChangePassword ? 'Vorläufiges Passwort' : 'Bisheriges Passwort', 'current-password')}
      {field('newPassword', 'Neues Passwort (mind. 8 Zeichen)', 'new-password', 8)}
      {field('repeat', 'Neues Passwort wiederholen', 'new-password', 8)}
      <Message msg={msg} />
      <button className="btn-primary" disabled={busy}>Passwort ändern</button>
    </form>
  );
}

function Message({ msg }) {
  if (!msg) return null;
  return <p className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-700'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>;
}
