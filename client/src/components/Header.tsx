import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { IconArrowRight, IconClose, IconHeart, IconLogout, IconMenu, IconUser } from './Icons';
import Logo from './Logo';
import { useAuth } from '../lib/auth';
import { initials } from '../lib/format';

const LINKS = [
  { to: '/', label: 'Início', end: true },
  { to: '/mapa', label: 'Mapa' },
  { to: '/pessoas', label: 'Pessoas e lugares' },
  { to: '/estatisticas', label: 'Estatísticas' },
  { to: '/comparar', label: 'Comparar anos' },
  { to: '/sobre', label: 'Sobre' },
];

function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  if (!user) return null;
  return (
    <div className="usermenu" ref={ref}>
      <button className="avatar-btn" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)} title={user.name}>
        <span className="avatar">{initials(user.name) || <IconUser width={16} />}</span>
      </button>
      {open && (
        <div className="usermenu__pop" role="menu">
          <div className="usermenu__who"><strong>{user.name}</strong><span>{user.username}</span></div>
          <Link role="menuitem" to="/conta" onClick={() => setOpen(false)}><IconHeart width={16} /> Meus favoritos</Link>
          {user.role === 'admin' && <Link role="menuitem" to="/admin" onClick={() => setOpen(false)}><IconUser width={16} /> Administração</Link>}
          <button role="menuitem" onClick={() => { setOpen(false); logout(); }}><IconLogout width={16} /> Sair</button>
        </div>
      )}
    </div>
  );
}

export default function Header() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const { user, ready } = useAuth();
  useEffect(() => setOpen(false), [loc.pathname]);
  const isMap = loc.pathname.startsWith('/mapa');
  return (
    <header className={`header ${isMap ? 'header--map' : ''}`}>
      <div className="header__inner">
        <Link to="/" className="brand" aria-label="Histórias Atlânticas — início">
          <Logo />
          <span className="brand__name">Histórias Atlânticas</span>
        </Link>
        <nav id="menu-principal" className={`nav ${open ? 'nav--open' : ''}`} aria-label="Principal">
          {LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => `nav__link ${isActive ? 'is-active' : ''}`}>{l.label}</NavLink>
          ))}
          {!user && ready && <Link to="/entrar" className="nav__link nav__link--mobile">Entrar</Link>}
        </nav>
        <div className="header__actions">
          {ready && !user && <Link className="pill pill--ghost hide-sm" to={`/entrar?volta=${encodeURIComponent(loc.pathname + loc.search)}`}>Entrar</Link>}
          {!isMap && <Link className="pill pill--dark hide-sm" to="/mapa">Explorar mapa <IconArrowRight width={14} /></Link>}
          <UserMenu />
          <button className="header__toggle" aria-expanded={open} aria-controls="menu-principal" onClick={() => setOpen((o) => !o)}>
            {open ? <IconClose /> : <IconMenu />}
            <span className="sr-only">Menu</span>
          </button>
        </div>
      </div>
    </header>
  );
}
