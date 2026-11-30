import { Link } from 'react-router-dom';
import FavoriteButton from './FavoriteButton';
import { IconArrowLeft, IconArrowRight, IconRoad } from './Icons';
import Spinner from './Spinner';
import { ResultCard, type ResultItem } from './ResultsList';
import type { Category, PlaceDetail } from '../lib/types';

interface Props {
  place: PlaceDetail | null;
  year: number;
  items: ResultItem[];
  categories: Category[];
  onBack: () => void;
  onSelect: (it: ResultItem) => void;
  onHover: (id: number | null) => void;
}

export default function PlacePanel({ place, year, items, categories, onBack, onSelect, onHover }: Props) {
  if (!place) return <div className="side__body"><Spinner inline label="Carregando lugar…" /></div>;
  const p = place.place;
  const total = place.people.length;
  return (
    <div className="side__body">
      <button className="link-btn" onClick={onBack}><IconArrowLeft width={16} /> Voltar aos resultados</button>
      <header className="dhead">
        <div className="dhead__eyebrow"><IconRoad width={14} /> Logradouro</div>
        <div className="dhead__row">
          <h2 className="dhead__title">{p.name}</h2>
          <FavoriteButton kind="street" id={p.id} />
        </div>
        {p.current && <p className="muted">Hoje: {p.current}</p>}
        {place.names.length > 1 && (
          <p className="small muted">Grafias no Almanak: {place.names.slice(0, 4).map((n) => n.label).join(' · ')}</p>
        )}
        <p className="small"><strong>{total}</strong> pessoas e estabelecimentos registrados aqui entre 1844 e 1889.</p>
      </header>
      <h3 className="dsec__title">Em {year} ({items.length})</h3>
      {items.length === 0 ? <p className="muted">Ninguém registrado neste logradouro em {year}.</p> : (
        <div className="results__grid results__grid--compact">
          {items.map((it) => <ResultCard key={it.entityId} it={it} categories={categories} onSelect={onSelect} onHover={onHover} />)}
        </div>
      )}
      <Link className="pill pill--dark pill--block mt" to={`/local/${p.id}`}>Ver história completa do lugar <IconArrowRight width={14} /></Link>
    </div>
  );
}
