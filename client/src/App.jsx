import { createContext, lazy, Suspense, useContext, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './lib/api.js';
import JoinPage from './pages/JoinPage.jsx';
import ParticipantPage from './pages/ParticipantPage.jsx';
import PrivacyPage from './pages/PrivacyPage.jsx';

// Lehrkraft-Bereich wird erst bei Bedarf geladen: Schüler-Geräte laden nur das Nötigste.
const LoginPage = lazy(() => import('./pages/AuthPages.jsx').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/AuthPages.jsx').then((m) => ({ default: m.RegisterPage })));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Editor = lazy(() => import('./pages/Editor.jsx'));
const Presenter = lazy(() => import('./pages/Presenter.jsx'));
const ResultsPage = lazy(() => import('./pages/ResultsPage.jsx'));

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

function RequireAuth({ children }) {
  const { teacher, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="p-10 text-center text-slate-500">Lädt …</div>;
  if (!teacher) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  return children;
}

export default function App() {
  const [auth, setAuth] = useState({ teacher: null, loading: true, registrationNeedsCode: false });
  useEffect(() => {
    api('/auth/me')
      .then((r) => setAuth({ teacher: r.teacher, loading: false, registrationNeedsCode: r.registrationNeedsCode }))
      .catch(() => setAuth((a) => ({ ...a, loading: false })));
  }, []);
  const value = {
    ...auth,
    setTeacher: (teacher) => setAuth((a) => ({ ...a, teacher })),
    logout: async () => {
      await api('/auth/logout', { method: 'POST', body: {} });
      setAuth((a) => ({ ...a, teacher: null }));
    },
  };
  return (
    <AuthCtx.Provider value={value}>
      <Suspense fallback={<div className="p-10 text-center text-slate-500">Lädt …</div>}>
      <Routes>
        <Route path="/" element={<JoinPage />} />
        <Route path="/j/:code" element={<ParticipantPage />} />
        <Route path="/datenschutz" element={<PrivacyPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/registrieren" element={<RegisterPage />} />
        <Route path="/app" element={<RequireAuth><Dashboard /></RequireAuth>} />
        <Route path="/app/edit/:id" element={<RequireAuth><Editor /></RequireAuth>} />
        <Route path="/app/present/:id" element={<RequireAuth><Presenter /></RequireAuth>} />
        <Route path="/app/results/:id" element={<RequireAuth><ResultsPage /></RequireAuth>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
    </AuthCtx.Provider>
  );
}
