import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { initials, yearSpan } from '../lib/format';
import type { Favorite } from '../lib/types';
import Spinner from '../components/Spinner';
import FavoriteButton from '../components/FavoriteButton';
import { IconPin, IconRoad, KindIcon } from '../components/Icons';

function NoteBox({ fav }: { fav: Favorite }) {
  const [note, setNote] = useState(fav.note);
  const [saved, setSaved] = useState(false);
  const save = async () => {
    if (note === fav.note) return;
    await api(`/me/favorites/${fav.kind}/${encodeURIComponent(fav.target)}`, { method: 'PATCH', json: { note } });
    fav.note = note;
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };
  return (
    <label className="notebox">
      <span className="sr-only">Anotação</span>
      <textarea rows={2} placeholder="Suas anotações…" value={note} onChange={(e) => setNote(e.target.value)} onBlur={save} />
      {saved && <small className="notebox__ok">Salvo</small>}
    </label>
  );
}

export default function AccountPage() {
  const { user, ready, logout, favorites } = useAuth();
  const [items, setItems] = useState<Favorite[] | null>(null);
  const [tab, setTab] = useState<'entity' | 'street'>('entity');
  const nav = useNavigate();

  useEffect(() => {
    if (!user) return;
    api<{ items: Favorite[] }>('/me/favorites').then((r) => setItems(r.items));
  }, [user, favorites.size]);

  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/entrar?volta=/conta" replace />;

  const ents = items?.filter((i) => i.kind === 'entity' && favorites.has(`entity:${i.target}`)) ?? [];
  const sts = items?.filter((i) => i.kind === 'street' && favorites.has(`street:${i.target}`)) ?? [];
  const list = tab === 'entity' ? ents : sts;

  return (
    <div className="page">
      <header className="acchead">
        <span className="avatar avatar--lg">{initials(user.name)}</span>
        <div>
          <h1>Olá, {user.name.split(' ')[0]}</h1>
          <p className="muted">{user.username}{user.role === 'admin' ? ' · administração' : ''}</p>
        </div>
        <div className="btn-row acchead__actions">
          {user.role === 'admin' && <Link className="pill pill--ghost" to="/admin">Administração</Link>}
          <button className="pill pill--ghost" onClick={async () => { await logout(); nav('/'); }}>Sair</button>
        </div>
      </header>

      <div className="acctabs">
        <div className="segbtns" role="tablist">
          <button role="tab" aria-selected={tab === 'entity'} className={`segbtn ${tab === 'entity' ? 'is-on' : ''}`} onClick={() => setTab('entity')}>Pessoas e estabelecimentos ({ents.length})</button>
          <button role="tab" aria-selected={tab === 'street'} className={`segbtn ${tab === 'street' ? 'is-on' : ''}`} onClick={() => setTab('street')}>Lugares ({sts.length})</button>
        </div>
        {ents.length > 0 && <Link className="pill pill--dark" to="/mapa?favoritos=1"><IconPin width={14} /> Ver favoritos no mapa</Link>}
      </div>

      {!items ? <Spinner /> : list.length === 0 ? (
        <div className="empty">
          <p><strong>Nenhum favorito ainda.</strong></p>
          <p className="muted">Toque no coração <span aria-hidden="true">♡</span> em um perfil, cartão do mapa ou página de lugar para salvá-lo aqui.</p>
          <Link className="pill pill--dark" to="/mapa">Explorar o mapa</Link>
        </div>
      ) : (
        <div className="favgrid">
          {list.map((f) => f.kind === 'entity' && f.entity ? (
            <article key={f.target} className="favcard">
              <div className="favcard__top">
                <span className="favcard__avatar" style={{ background: f.entity.categories[0]?.color }}>{initials(f.entity.name) || <KindIcon kind={f.entity.kind} />}</span>
                <div className="favcard__title">
                  <Link to={`/perfil/${f.entity.slug}`}><strong>{f.entity.name}</strong></Link>
                  <span className="muted small">{f.entity.categories.map((c) => c.short).join(' · ')} · {yearSpan(f.entity.first, f.entity.last)}</span>
                </div>
                <FavoriteButton kind="entity" id={f.entity.id} />
              </div>
              <NoteBox fav={f} />
              <div className="btn-row">
                <Link className="pill pill--ghost pill--sm" to={`/perfil/${f.entity.slug}`}>Perfil</Link>
                <Link className="pill pill--ghost pill--sm" to={`/mapa?e=${f.entity.id}&ano=${f.entity.first ?? ''}`}>No mapa</Link>
              </div>
            </article>
          ) : f.street ? (
            <article key={f.target} className="favcard">
              <div className="favcard__top">
                <span className="favcard__avatar favcard__avatar--place"><IconRoad /></span>
                <div className="favcard__title">
                  <Link to={`/local/${f.street.id}`}><strong>{f.street.name}</strong></Link>
                  <span className="muted small">{f.street.current_name ? `hoje: ${f.street.current_name} · ` : ''}{f.street.people} pessoas</span>
                </div>
                <FavoriteButton kind="street" id={f.street.id} />
              </div>
              <NoteBox fav={f} />
              <div className="btn-row">
                <Link className="pill pill--ghost pill--sm" to={`/local/${f.street.id}`}>História do lugar</Link>
                <Link className="pill pill--ghost pill--sm" to={`/mapa?lugar=${f.street.id}`}>No mapa</Link>
              </div>
            </article>
          ) : null)}
        </div>
      )}

      {user.role !== 'admin' && (
        <p className="mt small"><button className="link-btn" onClick={async () => {
          if (!confirm('Excluir sua conta e todos os favoritos? Esta ação não pode ser desfeita.')) return;
          await api('/me', { method: 'DELETE' });
          window.location.href = '/';
        }}>Excluir minha conta</button></p>
      )}
    </div>
  );
}
