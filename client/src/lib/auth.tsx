// Sessão do usuário e favoritos, compartilhados por todo o site.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from './api';
import type { User } from './types';

type FavKind = 'entity' | 'street';

interface AuthCtx {
  user: User | null;
  ready: boolean;
  favorites: Set<string>;
  isFavorite: (kind: FavKind, id: string | number) => boolean;
  toggleFavorite: (kind: FavKind, id: string | number) => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  updateUser: (u: User) => void;
  refreshFavorites: () => void;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
export const useAuth = () => useContext(Ctx);
const fk = (kind: FavKind, id: string | number) => `${kind}:${id}`;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const navigate = useNavigate();
  const location = useLocation();

  const refreshFavorites = useCallback(() => {
    api<{ items: { kind: FavKind; target: string }[] }>('/me/favorites')
      .then((r) => setFavorites(new Set(r.items.map((i) => fk(i.kind, i.target)))))
      .catch(() => setFavorites(new Set()));
  }, []);

  useEffect(() => {
    api<{ user: User | null }>('/auth/me').then((r) => setUser(r.user)).catch(() => setUser(null)).finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (user) refreshFavorites();
    else setFavorites(new Set());
  }, [user, refreshFavorites]);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api<{ user: User }>('/auth/login', { method: 'POST', json: { email, password } });
    setUser(r.user);
    return r.user;
  }, []);
  const register = useCallback(async (name: string, email: string, password: string) => {
    const r = await api<{ user: User }>('/auth/register', { method: 'POST', json: { name, email, password } });
    setUser(r.user);
    return r.user;
  }, []);
  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' });
    setUser(null);
  }, []);

  const isFavorite = useCallback((kind: FavKind, id: string | number) => favorites.has(fk(kind, id)), [favorites]);
  const toggleFavorite = useCallback(async (kind: FavKind, id: string | number) => {
    if (!user) {
      navigate(`/entrar?volta=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    const key = fk(kind, id);
    const had = favorites.has(key);
    setFavorites((s) => { const n = new Set(s); if (had) n.delete(key); else n.add(key); return n; });
    try {
      if (had) await api(`/me/favorites/${kind}/${encodeURIComponent(String(id))}`, { method: 'DELETE' });
      else await api('/me/favorites', { method: 'PUT', json: { kind, target: String(id) } });
    } catch {
      setFavorites((s) => { const n = new Set(s); if (had) n.add(key); else n.delete(key); return n; });
    }
  }, [user, favorites, navigate, location]);

  const value = useMemo(() => ({ user, ready, favorites, isFavorite, toggleFavorite, login, register, logout, updateUser: setUser, refreshFavorites }),
    [user, ready, favorites, isFavorite, toggleFavorite, login, register, logout, refreshFavorites]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
