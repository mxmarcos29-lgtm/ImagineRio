import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { api, invalidateData } from '../lib/api';
import { resetMapData } from '../lib/useMapData';
import Spinner from '../components/Spinner';
import Dashboard from './Dashboard';
import Review from './Review';
import Records from './Records';
import Entities from './Entities';
import Streets from './Streets';
import History from './History';
import Accounts from './Accounts';
import './admin.css';

interface Ctx {
  user: string;
  pending: number;
  refreshCounts: () => void;
  /** chamada após qualquer alteração: limpa caches públicos */
  changed: () => void;
  toast: (msg: string, kind?: 'ok' | 'error', undo?: () => void) => void;
}
const AdminCtx = createContext<Ctx>(null as unknown as Ctx);
export const useAdmin = () => useContext(AdminCtx);

export default function AdminApp() {
  const { user: me, ready, logout } = useAuth();
  const user = me?.role === 'admin' ? me.name : null;
  const [pending, setPending] = useState(0);
  const [toastMsg, setToast] = useState<{ msg: string; kind: string; undo?: () => void } | null>(null);
  const [resets, setResets] = useState(0);
  const timer = useRef(0);

  const refreshCounts = useCallback(() => {
    api<{ pending: Record<string, number>; resetRequests: number }>('/admin/stats').then((s) => {
      setPending(Object.values(s.pending).reduce((a, b) => a + b, 0));
      setResets(s.resetRequests);
    }).catch(() => undefined);
  }, []);
  useEffect(() => { if (user) refreshCounts(); }, [user, refreshCounts]);

  const toast = useCallback((msg: string, kind: 'ok' | 'error' = 'ok', undo?: () => void) => {
    setToast({ msg, kind, undo });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), undo ? 8000 : 3500);
  }, []);
  const changed = useCallback(() => {
    invalidateData();
    resetMapData();
    refreshCounts();
  }, [refreshCounts]);

  if (!ready) return <Spinner />;
  if (!me) return <Navigate to="/entrar?volta=/admin" replace />;
  if (!user) {
    return (
      <div className="page page--narrow">
        <h1>Acesso restrito</h1>
        <p>A área administrativa é exclusiva da equipe do projeto.</p>
        <Link className="pill pill--dark" to="/conta">Ir para minha conta</Link>
      </div>
    );
  }

  const tabs = [
    { to: '/admin', label: 'Painel', end: true },
    { to: '/admin/revisao', label: 'Revisão', badge: pending },
    { to: '/admin/registros', label: 'Registros' },
    { to: '/admin/entidades', label: 'Perfis e vínculos' },
    { to: '/admin/logradouros', label: 'Logradouros' },
    { to: '/admin/contas', label: 'Contas', badge: resets },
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
            <button className="link-btn" onClick={() => logout()}>Sair</button>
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
            <Route path="contas" element={<Accounts />} />
            <Route path="historico" element={<History />} />
          </Routes>
        </div>
        {toastMsg && <div className={`toast toast--${toastMsg.kind}`} role="status">{toastMsg.msg}{toastMsg.undo && <button className="toast__undo" onClick={() => { setToast(null); toastMsg.undo!(); }}>Desfazer</button>}</div>}
      </div>
    </AdminCtx.Provider>
  );
}
