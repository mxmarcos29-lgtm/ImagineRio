import { Link } from 'react-router-dom';
import Spinner from './Spinner';
import { IconArrowLeft, IconArrowRight, IconLink, IconTarget, KindIcon } from './Icons';
import { KIND_LABEL, PRECISION_LABEL, plural, yearSpan } from '../lib/format';
import type { Category, Profile } from '../lib/types';

interface Props {
  profile: Profile | null;
  error: string | null;
  year: number;
  categories: Category[];
  onBack: () => void;
  onYear: (y: number) => void;
  onFocus: (lat: number, lng: number) => void;
  onSelectEntity: (id: number) => void;
  onExpand: () => void;
}

export default function EntityPanel({ profile, error, year, onBack, onYear, onFocus, onSelectEntity, onExpand }: Props) {
  if (error) return <div className="panel__body"><button className="link-btn" onClick={onBack}><IconArrowLeft width={16} /> Voltar</button><p>{error}</p></div>;
  if (!profile) return <div className="panel__body"><Spinner label="Carregando perfil…" inline /></div>;

  const p = profile;
  const thisYear = p.records.filter((r) => r.year === year);
  const ys = p.yearsActive;
  const prevY = [...ys].reverse().find((y) => y < year);
  const nextY = ys.find((y) => y > year);
  const mainLoc = thisYear.flatMap((r) => r.locations).find((l) => l.lat != null);

  return (
    <div className="panel__body entity">
      <button className="link-btn entity__back" onClick={onBack}><IconArrowLeft width={16} /> Voltar aos filtros</button>

      <header className="entity__head" onClick={onExpand}>
        <div className="entity__kind"><KindIcon kind={p.entity.kind} width={16} height={16} /> {KIND_LABEL[p.entity.kind]}</div>
        <h2 className="entity__name">{p.entity.name}</h2>
        <div className="chips">
          {p.categories.map((c) => <span key={c.key} className="chip" style={{ '--c': c.color } as React.CSSProperties}>{c.short}</span>)}
        </div>
        <p className="entity__span">
          No Almanak de <strong>{yearSpan(p.firstYear, p.lastYear)}</strong> · {plural(ys.length, 'ano com registro', 'anos com registro')}
        </p>
      </header>

      <section className="entity__now" aria-label={`Em ${year}`}>
        <h3>Em {year}</h3>
        {thisYear.length ? (
          thisYear.map((r) => (
            <div key={r.id} className="now">
              <div className="now__cat" style={{ '--c': r.categoryInfo.color } as React.CSSProperties}>{r.categoryInfo.short}</div>
              <div className="now__addr">{r.address || 'Endereço não informado'}</div>
              {r.locations.length > 1 && (
                <ul className="now__parts">
                  {r.locations.map((l) => <li key={l.idx}>{l.role ? <em>{l.role}: </em> : null}{l.text}</li>)}
                </ul>
              )}
              {r.ad && <blockquote className="now__ad">“{r.ad}”</blockquote>}
              <div className="now__ref">{r.reference}</div>
            </div>
          ))
        ) : (
          <p className="muted">Não aparece no Almanak deste ano.</p>
        )}
        <div className="btn-row">
          {prevY && <button className="btn btn--small" onClick={() => onYear(prevY)}><IconArrowLeft width={14} /> {prevY}</button>}
          {mainLoc && <button className="btn btn--small" onClick={() => onFocus(mainLoc.lat!, mainLoc.lng!)}><IconTarget width={14} /> Centralizar</button>}
          {nextY && <button className="btn btn--small" onClick={() => onYear(nextY)}>{nextY} <IconArrowRight width={14} /></button>}
        </div>
        {mainLoc?.precision && <p className="hint">Posição no mapa: {PRECISION_LABEL[mainLoc.precision] || mainLoc.precision}.</p>}
      </section>

      <section aria-label="Endereços ao longo do tempo">
        <h3>Endereços ({p.periods.length})</h3>
        <ol className="periods">
          {p.periods.map((per, i) => {
            const current = year >= per.from && year <= per.to;
            return (
              <li key={i} className={current ? 'is-current' : ''}>
                <button className="periods__btn" onClick={() => { onYear(per.years.includes(year) ? year : per.from); if (per.lat != null) onFocus(per.lat, per.lng!); }}>
                  <span className="periods__n">{i + 1}</span>
                  <span className="periods__years">{yearSpan(per.from, per.to)}</span>
                  <span className="periods__addr">{per.addressText}{per.currentName && per.currentName !== per.streetName ? <small> hoje {per.currentName}</small> : null}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      {p.relationships.length > 0 && (
        <section aria-label="Vínculos">
          <h3>Vínculos e parcerias</h3>
          <ul className="rels">
            {p.relationships.map((r) => (
              <li key={r.id} className="rel">
                <span className="rel__label"><IconLink width={14} /> {r.label}</span>
                <button className="rel__other" onClick={() => onSelectEntity(r.other.id)}>{r.other.name}</button>
                <span className="rel__meta">
                  {yearSpan(r.startYear, r.endYear)}
                  <span className={`tag ${r.status === 'confirmada' ? 'tag--ok' : 'tag--maybe'}`}>{r.status === 'confirmada' ? 'confirmado' : 'possível'}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Link className="btn btn--primary btn--block" to={`/perfil/${p.entity.slug}`}>Ver perfil completo <IconArrowRight width={16} /></Link>
    </div>
  );
}
