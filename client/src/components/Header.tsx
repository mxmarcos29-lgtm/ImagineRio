import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { IconClose, IconMenu } from './Icons';

const LINKS = [
  { to: '/', label: 'Mapa', end: true },
  { to: '/pessoas', label: 'Pessoas e estabelecimentos' },
  { to: '/sobre', label: 'Sobre o projeto' },
];

export default function Header() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  return (
    <header className="header">
      <Link to="/" className="brand" aria-label="ImagineRio Saúde — página inicial">
        <svg className="brand__logo" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 8c-9.4 0-17 7.4-17 16.6C15 37 32 56 32 56s17-19 17-31.4C49 15.4 41.4 8 32 8z" fill="currentColor" /><path d="M29 17h6v6h6v6h-6v6h-6v-6h-6v-6h6z" fill="#1f3a4a" /></svg>
        <span className="brand__text">
          <strong>ImagineRio</strong>
          <span>Saúde no Rio oitocentista</span>
        </span>
      </Link>
      <button className="header__toggle" aria-expanded={open} aria-controls="menu-principal" onClick={() => setOpen((o) => !o)}>
        {open ? <IconClose /> : <IconMenu />}
        <span className="sr-only">Menu</span>
      </button>
      <nav id="menu-principal" className={`nav ${open ? 'nav--open' : ''}`} aria-label="Principal">
        {LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => `nav__link ${isActive || (l.to === '/' && loc.pathname === '/mapa') ? 'is-active' : ''}`}>
            {l.label}
          </NavLink>
        ))}
        <NavLink to="/admin" className={({ isActive }) => `nav__link nav__link--admin ${isActive ? 'is-active' : ''}`}>Administração</NavLink>
      </nav>
    </header>
  );
}
