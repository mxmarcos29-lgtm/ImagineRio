import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as L from 'leaflet';
import { getPlace } from '../lib/api';
import type { PlaceDetail } from '../lib/types';
import { BASE_LAYERS, RIO_CENTER } from '../config';
import { compactYears, fold, initials, yearSpan } from '../lib/format';
import Cite from '../components/Cite';
import Spinner from '../components/Spinner';
import FavoriteButton from '../components/FavoriteButton';
import { IconPin, IconRoad, IconSearch } from '../components/Icons';

function PlaceMap({ d }: { d: PlaceDetail }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { center: RIO_CENTER, zoom: 16, scrollWheelZoom: false });
    L.tileLayer(BASE_LAYERS[0].url, { attribution: BASE_LAYERS[0].attribution, subdomains: 'abcd', maxZoom: 19 }).addTo(m);
    const g = d.place.geom;
    if (g.length > 1) L.polyline(g, { color: '#ff6b3d', weight: 8, opacity: 0.55, lineCap: 'round' }).addTo(m);
    for (const p of d.people) {
      if (p.lat == null) continue;
      L.circleMarker([p.lat, p.lng!], { radius: 5, color: '#fff', weight: 1.5, fillColor: p.categories[0]?.color || '#333', fillOpacity: 0.95 })
        .bindTooltip(p.name).addTo(m);
    }
    if (g.length === 1) m.setView(g[0], 17);
    else if (g.length > 1) m.fitBounds(g, { padding: [30, 30], maxZoom: 17 });
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => { ro.disconnect(); m.stop(); m.remove(); };
  }, [d]);
  return <div ref={el} className="minimap" />;
}

export default function PlacePage() {
  const { id = '' } = useParams();
  const [d, setD] = useState<PlaceDetail | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [yearSel, setYearSel] = useState<number | null>(null);

  useEffect(() => {
    setD(null);
    getPlace(id).then((x) => { setD(x); document.title = `${x.place.name} · Histórias Atlânticas`; }).catch((e) => setErr(e.message));
  }, [id]);

  const years = useMemo(() => (d ? Object.keys(d.years).map(Number).sort((a, b) => a - b) : []), [d]);
  const peak = d ? Math.max(1, ...Object.values(d.years)) : 1;
  const people = useMemo(() => {
    if (!d) return [];
    const f = fold(q);
    return d.people.filter((p) => (!f || fold(p.name).includes(f)) && (yearSel == null || p.years.includes(yearSel)));
  }, [d, q, yearSel]);

  if (err) return <div className="page page--narrow"><h1>Lugar não encontrado</h1><p>{err}</p></div>;
  if (!d) return <Spinner label="Carregando lugar…" />;
  const p = d.place;

  return (
    <div className="page">
      <nav className="crumbs"><Link to="/mapa">Mapa</Link> / <span>{p.name}</span></nav>
      <header className="phead">
        <span className="phead__icon"><IconRoad width={28} height={28} /></span>
        <div className="phead__title">
          <span className="dhead__eyebrow">Logradouro</span>
          <h1>{p.name}</h1>
          {p.current && <p className="muted">Hoje: {p.current}</p>}
        </div>
        <div className="btn-row">
          <FavoriteButton kind="street" id={p.id} variant="pill" />
          <Link className="pill pill--dark" to={`/mapa?lugar=${p.id}${yearSel ? `&ano=${yearSel}` : ''}`}><IconPin width={14} /> Ver no mapa</Link>
        </div>
      </header>

      <div className="profile__grid">
        <section className="card">
          <h2>Onde fica</h2>
          <PlaceMap d={d} />
          <p className="hint">Traçado aproximado (certeza {p.certainty}). {p.notes}</p>
          {d.names.length > 0 && (
            <>
              <h3 className="mt">Como aparece no Almanak</h3>
              <ul className="variants">{d.names.map((n) => <li key={n.label}><strong>{n.label}</strong> <span className="muted">{yearSpan(n.from, n.to)} · {n.n}×</span></li>)}</ul>
            </>
          )}
        </section>
        <section className="card">
          <h2>Movimento ao longo dos anos</h2>
          <p className="muted small">Registros de saúde neste logradouro por ano. Clique em um ano para filtrar a lista.</p>
          <div className="yearbars">
            {years.map((y) => (
              <button key={y} className={`yearbars__bar ${yearSel === y ? 'is-on' : ''}`} style={{ height: `${10 + (d.years[y] / peak) * 90}%` }}
                title={`${y}: ${d.years[y]}`} aria-pressed={yearSel === y} onClick={() => setYearSel(yearSel === y ? null : y)} />
            ))}
          </div>
          <div className="yearbars__axis"><span>{years[0]}</span><span>{years[years.length - 1]}</span></div>
          <dl className="stats stats--mini">
            <div><dt>Pessoas e firmas</dt><dd>{d.people.length}</dd></div>
            <div><dt>Anos com registro</dt><dd>{years.length}</dd></div>
          </dl>
        </section>
      </div>

      <section className="card">
        <div className="card__head">
          <h2>Quem esteve aqui {yearSel ? `em ${yearSel}` : ''} ({people.length})</h2>
          {yearSel && <button className="link-btn" onClick={() => setYearSel(null)}>ver todos os anos</button>}
        </div>
        <div className="placefilter mb">
        <label className="search">
          <IconSearch />
          <input type="search" placeholder="Filtrar por nome…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filtrar por nome" />
        </label>
        <select value={yearSel ?? ''} onChange={(e) => setYearSel(e.target.value ? Number(e.target.value) : null)} aria-label="Filtrar por ano">
          <option value="">Todos os anos</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        </div>
        <ul className="dir">
          {people.map((x) => (
            <li key={x.id}>
              <Link to={`/perfil/${x.slug}`} className="dir__item">
                <span className="dir__icon" style={{ '--c': x.categories[0]?.color } as React.CSSProperties}>{initials(x.name)}</span>
                <span className="dir__name">{x.name}</span>
                <span className="dir__meta">
                  <span className="dir__years">{compactYears(x.years)}</span>
                  <span>{x.numbers.length ? `n.º ${x.numbers.slice(0, 4).join(', ')}` : 'sem número'}</span>
                  <span>{x.categories.map((c) => c.short).join(' · ')}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <Cite what={{ title: `${p.name} (logradouro)`, path: `/local/${p.id}` }} />
    </div>
  );
}
