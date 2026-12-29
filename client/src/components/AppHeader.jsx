import { Link } from 'react-router-dom';
import { useAuth } from '../App.jsx';

/** Kopfzeile des Lehrkraft-Bereichs. active: 'presentations' | 'results' | 'users' | 'account' */
export default function AppHeader({ active }) {
  const { teacher, logout } = useAuth();
  const item = (key, label, to, state) => (
    <Link to={to} state={state} aria-current={active === key ? 'page' : undefined} className={`btn-ghost px-3 sm:px-4 ${active === key ? 'bg-slate-200' : ''}`}>{label}</Link>
  );
  return (
    <header className="bg-white border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link to="/app" className="font-extrabold text-blue-800 text-xl">📊 KlassenLive</Link>
        <nav className="flex gap-1 order-last w-full overflow-x-auto md:order-none md:w-auto md:ml-4">
          {!teacher.mustChangePassword && (
            <>
              {item('presentations', 'Präsentationen', '/app')}
              {item('results', 'Ergebnisse', '/app', { tab: 'results' })}
              {teacher.role === 'admin' && item('users', 'Nutzer', '/app/nutzer')}
            </>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-1 text-sm">
          <Link to="/app/konto" title="Mein Konto" className={`btn-ghost px-2 sm:px-3 ${active === 'account' ? 'bg-slate-200' : ''}`}>
            <span className="truncate max-w-28 sm:max-w-48">{teacher.name}</span>
          </Link>
          <button className="btn-ghost px-2 sm:px-3" onClick={logout}>Abmelden</button>
        </div>
      </div>
    </header>
  );
}
