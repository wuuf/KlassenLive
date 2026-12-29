import { useEffect, useState } from 'react';
import { api, BASE } from '../lib/api.js';
import { useAuth } from '../App.jsx';
import AppHeader from '../components/AppHeader.jsx';
import LegalLinks from '../components/LegalLinks.jsx';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const fmtDay = (ts) => new Date(ts).toLocaleDateString('de-DE', { dateStyle: 'medium' });

export default function UsersPage() {
  const { teacher, setTeacher, setRegistrationOpen } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(null); // { type: 'edit' | 'delete' | 'password', user?, password? }

  const load = () => api('/admin/users').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const act = async (fn) => {
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    }
    await load();
  };

  const toggleActive = (u) => {
    if (u.active && !window.confirm(`Konto von ${u.name} sperren? Die Person wird sofort abgemeldet, eine laufende Sitzung wird beendet. Präsentationen und Ergebnisse bleiben erhalten.`)) return;
    act(() => api(`/admin/users/${u.id}`, { method: 'PUT', body: { active: !u.active } }));
  };
  const resetPassword = (u) => {
    if (!window.confirm(`Neues vorläufiges Passwort für ${u.name} erzeugen? Das bisherige Passwort gilt dann nicht mehr.`)) return;
    act(async () => {
      const r = await api(`/admin/users/${u.id}/password`, { method: 'POST', body: {} });
      setDialog({ type: 'password', user: r.user, password: r.password });
    });
  };

  const s = search.trim().toLowerCase();
  const users = (data?.users || []).filter((u) => !s || u.name.toLowerCase().includes(s) || u.email.includes(s));

  return (
    <div className="min-h-full">
      <AppHeader active="users" />
      <main className="max-w-6xl mx-auto px-4 py-8">
        {error && <div className="mb-4 rounded-lg bg-red-50 text-red-800 px-4 py-3" role="alert">{error}</div>}
        <div className="flex flex-wrap items-center gap-3 mb-2">
          <h1 className="text-2xl font-bold mr-auto">Nutzer</h1>
          <button className="btn-primary" onClick={() => setDialog({ type: 'edit' })}>+ Konto anlegen</button>
        </div>
        <p className="text-slate-600 mb-6">Konten für Lehrkräfte. Schülerinnen und Schüler brauchen kein Konto.</p>

        {data === null ? (
          !error && <p className="text-slate-500">Lädt …</p>
        ) : (
          <>
            <label className="card p-4 mb-6 flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                className="mt-1 size-4 accent-blue-700"
                checked={data.registrationOpen}
                onChange={(e) => {
                  const registrationOpen = e.target.checked;
                  setData({ ...data, registrationOpen });
                  act(async () => {
                    const r = await api('/admin/settings', { method: 'PUT', body: { registrationOpen } });
                    setRegistrationOpen(r.registrationOpen);
                  });
                }}
              />
              <span>
                <span className="font-semibold block">Lehrkräfte dürfen sich selbst registrieren</span>
                <span className="text-sm text-slate-600">
                  {!data.registrationOpen
                    ? 'Neue Konten kann nur die Administration anlegen.'
                    : data.registrationNeedsCode
                      ? 'Dafür brauchen sie den Registrierungscode der Schule.'
                      : 'Achtung: Es ist kein Registrierungscode eingestellt. Jede Person, die die Adresse kennt, kann ein Konto anlegen.'}
                </span>
              </span>
            </label>

            {data.users.length > 5 && (
              <input className="input mb-4 max-w-sm" type="search" aria-label="Nutzer suchen" placeholder="Name oder E-Mail suchen" value={search} onChange={(e) => setSearch(e.target.value)} />
            )}

            <ul className="card divide-y divide-slate-200">
              {users.map((u) => {
                const self = u.id === teacher.id;
                return (
                  <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                    <div className="flex-1 min-w-60">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`font-semibold break-words min-w-0 ${u.active ? '' : 'text-slate-500'}`}>{u.name}</span>
                        {self && <span className="text-sm text-slate-500">(du)</span>}
                        {u.role === 'admin' && <Badge className="bg-blue-100 text-blue-800">Administration</Badge>}
                        {!u.active && <Badge className="bg-red-100 text-red-800">Gesperrt</Badge>}
                        {u.active && u.mustChangePassword && <Badge className="bg-amber-100 text-amber-900">Vorläufiges Passwort</Badge>}
                      </div>
                      <div className="text-sm text-slate-600 break-all">{u.email}</div>
                      <div className="text-sm text-slate-500">
                        {plural(u.presentations, 'Präsentation', 'Präsentationen')} · {plural(u.results, 'Ergebnis', 'Ergebnisse')} · seit {fmtDay(u.createdAt)}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1 text-sm -ml-3 md:ml-0">
                      <button className="btn-ghost px-3" onClick={() => setDialog({ type: 'edit', user: u })}>Bearbeiten</button>
                      {!self && (
                        <>
                          <button className="btn-ghost px-3" onClick={() => resetPassword(u)}>Neues Passwort</button>
                          <button className="btn-ghost px-3" onClick={() => toggleActive(u)}>{u.active ? 'Sperren' : 'Entsperren'}</button>
                          <button className="btn-ghost px-3 text-red-700" onClick={() => setDialog({ type: 'delete', user: u })}>Löschen</button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
              {users.length === 0 && <li className="p-8 text-center text-slate-600">Kein Konto gefunden.</li>}
            </ul>
          </>
        )}
      </main>
      <footer className="text-center text-sm text-slate-600 pb-6 space-x-4"><LegalLinks /></footer>

      {dialog?.type === 'edit' && (
        <EditDialog
          user={dialog.user}
          self={dialog.user?.id === teacher.id}
          onClose={() => setDialog(null)}
          onSaved={(r) => {
            if (r.user.id === teacher.id) setTeacher({ ...teacher, name: r.user.name, email: r.user.email });
            setDialog(r.password ? { type: 'password', user: r.user, password: r.password } : null);
            load();
          }}
        />
      )}
      {dialog?.type === 'delete' && <DeleteDialog user={dialog.user} onClose={() => setDialog(null)} onDeleted={() => { setDialog(null); load(); }} />}
      {dialog?.type === 'password' && <PasswordDialog user={dialog.user} password={dialog.password} onClose={() => setDialog(null)} />}
    </div>
  );
}

const Badge = ({ className, children }) => <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${className}`}>{children}</span>;

function Dialog({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
      <div className="card w-full max-w-md p-6 max-h-full overflow-auto">
        <h2 id="dialog-title" className="text-xl font-bold mb-4">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function EditDialog({ user, self, onClose, onSaved }) {
  const [form, setForm] = useState({ name: user?.name || '', email: user?.email || '', role: user?.role || 'teacher' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <Dialog title={user ? 'Konto bearbeiten' : 'Konto anlegen'} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            onSaved(await api(user ? `/admin/users/${user.id}` : '/admin/users', { method: user ? 'PUT' : 'POST', body: form }));
          } catch (err) {
            setError(err.message);
            setBusy(false);
          }
        }}
      >
        <div>
          <label className="label" htmlFor="u-name">Name</label>
          <input id="u-name" className="input" value={form.name} maxLength={80} onChange={set('name')} placeholder="z. B. Frau Müller" autoComplete="off" autoFocus required />
        </div>
        <div>
          <label className="label" htmlFor="u-email">E-Mail</label>
          <input id="u-email" type="email" className="input" value={form.email} onChange={set('email')} autoComplete="off" required />
        </div>
        <div>
          <label className="label" htmlFor="u-role">Rolle</label>
          <select id="u-role" className="input" value={form.role} onChange={set('role')} disabled={self}>
            <option value="teacher">Lehrkraft</option>
            <option value="admin">Administration (verwaltet zusätzlich die Konten)</option>
          </select>
          {self && <p className="text-sm text-slate-500 mt-1">Deine eigene Rolle kannst du nicht ändern.</p>}
        </div>
        {!user && <p className="text-sm text-slate-600">Du bekommst gleich ein vorläufiges Passwort zum Weitergeben. Es wird keine E-Mail verschickt.</p>}
        {error && <p className="text-red-700 text-sm" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Abbrechen</button>
          <button className="btn-primary" disabled={busy}>{user ? 'Speichern' : 'Anlegen'}</button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteDialog({ user, onClose, onDeleted }) {
  const hasContent = user.presentations + user.results > 0;
  const [transfer, setTransfer] = useState(hasContent);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const option = (value, title, text) => (
    <label className={`flex gap-3 rounded-lg border-2 p-3 cursor-pointer ${transfer === value ? 'border-blue-700 bg-blue-50' : 'border-slate-200'}`}>
      <input type="radio" name="transfer" className="mt-1 accent-blue-700" checked={transfer === value} onChange={() => setTransfer(value)} />
      <span><span className="font-semibold block">{title}</span><span className="text-sm text-slate-600">{text}</span></span>
    </label>
  );
  return (
    <Dialog title={`Konto von ${user.name} löschen?`} onClose={onClose}>
      <p className="text-slate-700 mb-4">Das Konto lässt sich nicht wiederherstellen. Wenn du den Zugang nur vorübergehend schließen willst, sperre es stattdessen.</p>
      {hasContent && (
        <div className="space-y-2 mb-4">
          <p className="label">{plural(user.presentations, 'Präsentation', 'Präsentationen')} und {plural(user.results, 'Ergebnis', 'Ergebnisse')}</p>
          {option(true, 'Mir übertragen', `Präsentationen landen bei dir im Ordner „${user.name}“.`)}
          {option(false, 'Mitlöschen', 'Alles wird endgültig gelöscht.')}
        </div>
      )}
      {error && <p className="text-red-700 text-sm mb-3" role="alert">{error}</p>}
      <div className="flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>Abbrechen</button>
        <button
          className="btn-danger"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await api(`/admin/users/${user.id}${transfer ? '?transfer=1' : ''}`, { method: 'DELETE' });
              onDeleted();
            } catch (err) {
              setError(err.message);
              setBusy(false);
            }
          }}
        >
          Konto löschen
        </button>
      </div>
    </Dialog>
  );
}

function PasswordDialog({ user, password, onClose }) {
  const [copied, setCopied] = useState(false);
  const text = `Zugang zu KlassenLive\nAdresse: ${window.location.origin}${BASE}/login\nE-Mail: ${user.email}\nVorläufiges Passwort: ${password}`;
  return (
    <Dialog title={`Zugangsdaten für ${user.name}`} onClose={onClose}>
      <p className="text-slate-700 mb-3">Gib diese Daten persönlich weiter. Das Passwort wird nur jetzt angezeigt und muss bei der ersten Anmeldung geändert werden.</p>
      <pre className="rounded-lg bg-slate-100 p-4 text-sm whitespace-pre-wrap break-words mb-4 select-all">{text}</pre>
      <div className="flex justify-end gap-2">
        {navigator.clipboard && (
          <button className="btn-secondary" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}>{copied ? 'Kopiert ✓' : 'Kopieren'}</button>
        )}
        <button className="btn-primary" onClick={onClose}>Fertig</button>
      </div>
    </Dialog>
  );
}
