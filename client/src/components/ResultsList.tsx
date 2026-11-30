import { useEffect, useState } from 'react';
import FavoriteButton from './FavoriteButton';
import { IconMove, IconSwap, KindIcon } from './Icons';
import { KIND_LABEL, initials, yearSpan } from '../lib/format';
import type { Category, Kind } from '../lib/types';

export interface ResultItem {
  entityId: number;
  name: string;
  kind: Kind;
  cat: number;
  cats: number[];
  street: string | null;
  lat: number;
  lng: number;
  moved: boolean;
  profession: boolean;
  firstYear: number | null;
  lastYear: number | null;
}

export type SortKey = 'relevancia' | 'nome' | 'mudancas';

interface Props {
  items: ResultItem[];
  total: number;
  year: number;
  categories: Category[];
  sort: SortKey;
  onSort: (s: SortKey) => void;
  onSelect: (it: ResultItem) => void;
  onHover: (id: number | null) => void;
  filterLabel?: string | null;
  onClearFilter?: () => void;
  areaOnly: boolean;
}

const PAGE = 40;

export function ResultCard({ it, categories, onSelect, onHover }: { it: ResultItem; categories: Category[]; onSelect: (it: ResultItem) => void; onHover: (id: number | null) => void }) {
  const c = categories[it.cat];
  return (
    <article className="rcard" onMouseEnter={() => onHover(it.entityId)} onMouseLeave={() => onHover(null)}>
      <button className="rcard__hit" onClick={() => onSelect(it)} aria-label={`Abrir ${it.name}`} />
      <div className="rcard__visual" style={{ '--c': c?.color || '#888' } as React.CSSProperties}>
        <span className="rcard__avatar">{initials(it.name) || <KindIcon kind={it.kind} />}</span>
        <span className="rcard__kind"><KindIcon kind={it.kind} width={13} height={13} /> {KIND_LABEL[it.kind]}</span>
        <div className="rcard__fav"><FavoriteButton kind="entity" id={it.entityId} /></div>
      </div>
      <div className="rcard__body">
        <h3 className="rcard__name">{it.name}</h3>
        <div className="rcard__meta">
          <span className="rcard__cat"><i style={{ background: c?.color }} />{it.cats.map((x) => categories[x]?.short).join(' · ')}</span>
          <span className="rcard__years">{yearSpan(it.firstYear, it.lastYear)}</span>
        </div>
        {it.street && <div className="rcard__street">{it.street}</div>}
        {(it.moved || it.profession) && (
          <div className="rcard__badges">
            {it.moved && <span className="badge-soft badge-soft--orange"><IconMove width={12} height={12} /> mudou de endereço</span>}
            {it.profession && <span className="badge-soft badge-soft--teal"><IconSwap width={12} height={12} /> mudou de atividade</span>}
          </div>
        )}
      </div>
    </article>
  );
}

export default function ResultsList({ items, total, year, categories, sort, onSort, onSelect, onHover, filterLabel, onClearFilter, areaOnly }: Props) {
  const [n, setN] = useState(PAGE);
  useEffect(() => setN(PAGE), [items]);
  return (
    <div className="results">
      <div className="results__head">
        <h2><strong>{items.length.toLocaleString('pt-BR')}</strong> {items.length === 1 ? 'resultado' : 'resultados'}</h2>
        <label className="sortsel">
          <span className="sr-only">Ordenar</span>
          <select value={sort} onChange={(e) => onSort(e.target.value as SortKey)}>
            <option value="relevancia">Mais registros</option>
            <option value="nome">Nome (A–Z)</option>
            <option value="mudancas">Mudanças primeiro</option>
          </select>
        </label>
      </div>
      <p className="results__sub">
        Em {year}{areaOnly && total !== items.length ? ` · na área visível do mapa (${total.toLocaleString('pt-BR')} no total)` : ''}
      </p>
      {filterLabel && (
        <div className="filterchip">Filtrando por “{filterLabel}” <button onClick={onClearFilter} aria-label="Remover filtro">✕</button></div>
      )}
      {items.length === 0 ? (
        <div className="results__empty">
          <p>Nenhum resultado {areaOnly ? 'nesta área do mapa' : 'com esses filtros'} em {year}.</p>
          <p className="muted">Tente afastar o mapa, mudar o ano ou limpar os filtros.</p>
        </div>
      ) : (
        <div className="results__grid">
          {items.slice(0, n).map((it) => <ResultCard key={it.entityId} it={it} categories={categories} onSelect={onSelect} onHover={onHover} />)}
        </div>
      )}
      {items.length > n && <button className="pill pill--ghost pill--block" onClick={() => setN(n + PAGE)}>Mostrar mais ({items.length - n})</button>}
    </div>
  );
}
