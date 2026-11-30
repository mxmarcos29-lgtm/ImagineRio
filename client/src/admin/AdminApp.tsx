import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { api, ApiError, invalidateData } from '../lib/api';
import { resetMapData } from '../lib/useMapData';
import Spinner from '../components/Spinner';
import Dashboard from './Dashboard';
import Review from './Review';
import Records from './Records';
import Entities from './Entities';
import Streets from './Streets';
import History from './History';
import './admin.css';

interface Ctx {
  user: string;
  pending: number;
  refreshCounts: () => void;
  /** chamada após qualquer alteração: limpa caches públicos */
  changed: () => void;
  toast: (msg: string, kind?: 'ok' | 'error') => void;
}
const AdminCtx = createContext<Ctx>(null as unknown as Ctx);
export const useAdmin = () => useContext(AdminCtx);

function Login({ onLogin }: { onLogin: (u: string) => void }) {
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="page page--narrow">
      <form className="card login form" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr('');
        try {
          const r = await api<{ user: { username: string } }>('/admin/login', { method: 'POST', json: { username, password } });
          onLogin(r.user.username);
        } catch (ex) {
          setErr((ex as Error).message);
        } finally {
          setBusy(false);
        }
      }}>
        <h1>Administração</h1>
        <p className="muted">Acesso restrito à equipe do projeto.</p>
        <label>Usuário<input autoComplete="username" value={username} onChange={(e) => setU(e.target.value)} required /></label>
        <label>Senha<input type="password" autoComplete="current-password" value={password} onChange={(e) => setP(e.target.value)} required /></label>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  );
}

export default function AdminApp() {
  const [user, setUser] = useState<string | null | undefined>(undefined);
  const [pending, setPending] = useState(0);
  const [toastMsg, setToast] = useState<{ msg: string; kind: string } | null>(null);

  useEffect(() => {
    api<{ user: { username: string } }>('/admin/me').then((r) => setUser(r.user.username)).catch((e) => setUser(e instanceof ApiError && e.status === 401 ? null : null));
  }, []);

  const refreshCounts = useCallback(() => {
    api<{ pending: Record<string, number> }>('/admin/stats').then((s) => setPending(Object.values(s.pending).reduce((a, b) => a + b, 0))).catch(() => undefined);
  }, []);
  useEffect(() => { if (user) refreshCounts(); }, [user, refreshCounts]);

  const toast = useCallback((msg: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 3500);
  }, []);
  const changed = useCallback(() => {
    invalidateData();
    resetMapData();
    refreshCounts();
  }, [refreshCounts]);

  if (user === undefined) return <Spinner />;
  if (user === null) return <Login onLogin={setUser} />;

  const tabs = [
    { to: '/admin', label: 'Painel', end: true },
    { to: '/admin/revisao', label: 'Revisão', badge: pending },
    { to: '/admin/registros', label: 'Registros' },
    { to: '/admin/entidades', label: 'Perfis e vínculos' },
    { to: '/admin/logradouros', label: 'Logradouros' },
    { to: '/admin/historico', label: 'Histórico' },
  ];

  return (
    <AdminCtx.Provider value={{ user, pending, refreshCounts, changed, toast }}>
      <div className="admin">
        <div className="admin__bar">
          <nav className="admin__tabs" aria-label="Administração">
            {tabs.map((t) => (
              <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `admin__tab ${isActive ? 'is-active' : ''}`}>
                {t.label}{t.badge ? <span className="badge">{t.badge}</span> : null}
              </NavLink>
            ))}
          </nav>
          <div className="admin__user">
            <span className="muted">{user}</span>
            <button className="link-btn" onClick={async () => { await api('/admin/logout', { method: 'POST' }); setUser(null); }}>Sair</button>
          </div>
        </div>
        <div className="admin__content">
          <Routes>
            <Route index element={<Dashboard />} />
            <Route path="revisao" element={<Review />} />
            <Route path="registros" element={<Records />} />
            <Route path="entidades" element={<Entities />} />
            <Route path="entidades/:id" element={<Entities />} />
            <Route path="logradouros" element={<Streets />} />
            <Route path="historico" element={<History />} />
          </Routes>
        </div>
        {toastMsg && <div className={`toast toast--${toastMsg.kind}`} role="status">{toastMsg.msg}</div>}
      </div>
    </AdminCtx.Provider>
  );
}
