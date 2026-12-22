import { Link } from 'react-router-dom';
import Spinner from './Spinner';
import FavoriteButton from './FavoriteButton';
import ProfessionLanes from './ProfessionLanes';
import { IconArrowLeft, IconArrowRight, IconEye, IconEyeOff, IconLink, IconSwap, IconTarget, KindIcon } from './Icons';
import { groupEntries, KIND_LABEL, PRECISION_LABEL, initials, plural, yearSpan } from '../lib/format';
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
  onSelectPlace?: (streetId: string) => void;
  focus?: boolean;
  onToggleFocus?: () => void;
  backLabel?: string;
}

export default function EntityPanel({ profile, error, year, onBack, onYear, onFocus, onSelectEntity, onSelectPlace, focus, onToggleFocus, backLabel = 'Voltar aos resultados' }: Props) {
  if (error) return <div className="side__body"><button className="link-btn" onClick={onBack}><IconArrowLeft width={16} /> Voltar</button><p>{error}</p></div>;
  if (!profile) return <div className="side__body"><Spinner label="Carregando perfil…" inline /></div>;

  const p = profile;
  const thisYear = groupEntries(p.records.filter((r) => r.year === year));
  const ys = p.yearsActive;
  const prevY = [...ys].reverse().find((y) => y < year);
  const nextY = ys.find((y) => y > year);
  const mainLoc = thisYear.flatMap((r) => r.locations).find((l) => l.lat != null);
  const change = p.professions.changes.find((c) => c.year === year);
  const color = p.categories[0]?.color;

  return (
    <div className="side__body entity">
      <button className="link-btn" onClick={onBack}><IconArrowLeft width={16} /> {backLabel}</button>

      <header className="dhead">
        <div className="dhead__visual" style={{ '--c': color } as React.CSSProperties}>
          <span className="rcard__avatar">{initials(p.entity.name) || <KindIcon kind={p.entity.kind} />}</span>
          <div className="rcard__fav"><FavoriteButton kind="entity" id={p.entity.id} /></div>
        </div>
        <div className="dhead__eyebrow"><KindIcon kind={p.entity.kind} width={14} height={14} /> {KIND_LABEL[p.entity.kind]}</div>
        <h2 className="dhead__title">{p.entity.name}</h2>
        <div className="chips">
          {p.categories.map((c) => <span key={c.key} className="chip" style={{ '--c': c.color } as React.CSSProperties}>{c.short}</span>)}
        </div>
        <p className="small muted">No Almanak de <strong>{yearSpan(p.firstYear, p.lastYear)}</strong> · {plural(ys.length, 'ano com registro', 'anos com registro')}</p>
        {onToggleFocus && (
          <button className={`focusbtn ${focus ? 'is-on' : ''}`} aria-pressed={!!focus} onClick={onToggleFocus}>
            {focus ? <IconEye width={16} /> : <IconEyeOff width={16} />}
            {focus ? 'Mostrar todos os pontos de novo' : 'Mostrar só esta trajetória no mapa'}
          </button>
        )}
      </header>

      <section className="dsec">
        <h3 className="dsec__title">Em {year}</h3>
        {change && change.real && (
          <div className="notice notice--teal"><IconSwap width={16} /> {change.text}</div>
        )}
        {thisYear.length ? thisYear.map((r) => (
          <div key={r.id} className="now">
            <div className="now__cats">{r.lists.map((c) => <span key={c.key} className="now__cat" style={{ '--c': c.color } as React.CSSProperties}>{c.short}</span>)}</div>
            <div className="now__addr">{r.address || 'Endereço não informado'}</div>
            {r.locations.length > 1 && (
              <ul className="now__parts">{r.locations.map((l) => <li key={l.idx}>{l.role ? <em>{l.role}: </em> : null}{l.text}</li>)}</ul>
            )}
            {r.ad && <blockquote className="now__ad">“{r.ad}”</blockquote>}
            <div className="now__ref">{r.reference}</div>
          </div>
        )) : <p className="muted">Não aparece no Almanak deste ano.</p>}
        <div className="btn-row">
          {prevY && <button className="pill pill--ghost pill--sm" onClick={() => onYear(prevY)}><IconArrowLeft width={14} /> {prevY}</button>}
          {mainLoc && <button className="pill pill--ghost pill--sm" onClick={() => onFocus(mainLoc.lat!, mainLoc.lng!)}><IconTarget width={14} /> Centralizar</button>}
          {nextY && <button className="pill pill--ghost pill--sm" onClick={() => onYear(nextY)}>{nextY} <IconArrowRight width={14} /></button>}
        </div>
        {mainLoc?.precision && <p className="hint">Posição no mapa: {PRECISION_LABEL[mainLoc.precision] || mainLoc.precision}.</p>}
      </section>

      {p.professions.spans.length > 0 && (
        <section className="dsec">
          <h3 className="dsec__title">Atividades ao longo do tempo</h3>
          <ProfessionLanes spans={p.professions.spans} from={p.firstYear!} to={p.lastYear!} year={year} onYear={onYear} compact />
        </section>
      )}

      <section className="dsec">
        <h3 className="dsec__title">Endereços ({p.periods.length})</h3>
        {p.addressNote && <p className="notice notice--warn">{p.addressNote}</p>}
        <ol className="periods">
          {p.periods.map((per, i) => {
            const current = year >= per.from && year <= per.to;
            return (
              <li key={i} className={current ? 'is-current' : ''}>
                <button className="periods__btn" onClick={() => { onYear(per.years.includes(year) ? year : per.from); if (per.lat != null) onFocus(per.lat, per.lng!); }}>
                  <span className="periods__n">{i + 1}</span>
                  <span className="periods__years">{yearSpan(per.from, per.to)}</span>
                  <span className="periods__addr">{per.addressText}{per.currentName && per.currentName !== per.streetName ? <small>hoje {per.currentName}</small> : null}</span>
                </button>
                {per.streetId && onSelectPlace && <button className="periods__place" onClick={() => onSelectPlace(per.streetId!)} title="Ver quem mais estava nesta rua">rua</button>}
              </li>
            );
          })}
        </ol>
      </section>

      {p.relationships.length > 0 && (
        <section className="dsec">
          <h3 className="dsec__title">Vínculos e parcerias</h3>
          <ul className="rels">
            {p.relationships.map((r) => (
              <li key={r.id} className="rel">
                <span className="rel__label"><IconLink width={14} /> {r.label}</span>
                <button className="rel__other" onClick={() => onSelectEntity(r.other.id)}>{r.other.name}</button>
                <span className="rel__meta">{yearSpan(r.startYear, r.endYear)}
                  <span className={`tag ${r.status === 'confirmada' ? 'tag--ok' : 'tag--maybe'}`}>{r.status === 'confirmada' ? 'confirmado' : 'possível'}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Link className="pill pill--dark pill--block" to={`/perfil/${p.entity.slug}`}>Ver perfil completo <IconArrowRight width={14} /></Link>
    </div>
  );
}
