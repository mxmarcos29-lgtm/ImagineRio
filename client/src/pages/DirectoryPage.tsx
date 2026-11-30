import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Spinner from '../components/Spinner';
import { IconSearch, IconSwap } from '../components/Icons';
import FavoriteButton from '../components/FavoriteButton';
import { getMeta, listEntities } from '../lib/api';
import { KIND_LABEL, initials, plural, yearSpan } from '../lib/format';
import type { EntityListItem, Meta } from '../lib/types';

export default function DirectoryPage() {
  const [params, setParams] = useSearchParams();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [res, setRes] = useState<{ total: number; items: EntityListItem[]; limit: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const q = params.get('q') || '';
  const cat = params.get('cat') || '';
  const kind = params.get('tipo') || '';
  const sort = params.get('ordem') || 'nome';
  const page = Number(params.get('pagina')) || 1;
  const changed = params.get('mudou') === '1';
  const [text, setText] = useState(q);

  useEffect(() => { getMeta().then(setMeta).catch(() => undefined); }, []);
  useEffect(() => {
    setLoading(true);
    const t = setTimeout(() => {
      listEntities({ q, cat, kind, sort, page, limit: 30, mudou: changed ? '1' : undefined }).then(setRes).finally(() => setLoading(false));
    }, 120);
    return () => clearTimeout(t);
  }, [q, cat, kind, sort, page, changed]);
  useEffect(() => {
    const t = setTimeout(() => { if (text !== q) set({ q: text, pagina: '' }); }, 300);
    return () => clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  function set(changes: Record<string, string>) {
    const n = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v) n.set(k, v); else n.delete(k); }
    setParams(n, { replace: true });
  }

  const pages = res ? Math.ceil(res.total / res.limit) : 1;

  return (
    <div className="page">
      <header className="page__head">
        <span className="eyebrow">• Diretório</span>
        <h1>Pessoas e lugares</h1>
        <p className="lead">Médicos, boticários, barbeiros, parteiras, dentistas, firmas e casas de saúde registrados no Almanak Laemmert entre {meta ? `${meta.years[0]} e ${meta.years[meta.years.length - 1]}` : '1844 e 1889'}.</p>
      </header>

      <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <label className="search search--big">
          <IconSearch />
          <span className="sr-only">Buscar por nome</span>
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Buscar por nome ou grafia…" />
        </label>
        <label className="select">
          <span>Categoria</span>
          <select value={cat} onChange={(e) => set({ cat: e.target.value, pagina: '' })}>
            <option value="">Todas</option>
            {meta?.categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </label>
        <label className="select">
          <span>Tipo</span>
          <select value={kind} onChange={(e) => set({ tipo: e.target.value, pagina: '' })}>
            <option value="">Todos</option>
            {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="select">
          <span>Ordenar</span>
          <select value={sort} onChange={(e) => set({ ordem: e.target.value === 'nome' ? '' : e.target.value, pagina: '' })}>
            <option value="nome">Nome</option>
            <option value="inicio">Primeiro ano</option>
            <option value="registros">Mais registros</option>
          </select>
        </label>
        <label className="toggle toggle--inline">
          <span className="toggle__text">Só quem mudou de atividade</span>
          <input type="checkbox" role="switch" checked={changed} onChange={(e) => set({ mudou: e.target.checked ? '1' : '', pagina: '' })} />
          <span className="toggle__track" aria-hidden="true"><span /></span>
        </label>
      </form>

      <p className="muted" aria-live="polite">{res ? plural(res.total, 'resultado', 'resultados') : ' '}</p>

      {loading && !res ? <Spinner /> : (
        <ul className={`dir ${loading ? 'is-loading' : ''}`}>
          {res?.items.map((e) => (
            <li key={e.id}>
              <Link to={`/perfil/${e.slug}`} className="dir__item">
                <span className="dir__icon" style={{ '--c': e.categories[0]?.color } as React.CSSProperties}>{initials(e.name)}</span>
                <span className="dir__name">{e.name}</span>
                <span className="dir__meta">
                  <span className="dir__years">{yearSpan(e.firstYear, e.lastYear)}</span>
                  <span className="dir__cats">{e.categories.map((c) => c.short).join(' · ')}</span>
                  {!!e.professionChanges && <span className="badge-soft badge-soft--teal"><IconSwap width={11} height={11} /> mudou de atividade</span>}
                </span>
                <span className="dir__fav"><FavoriteButton kind="entity" id={e.id} /></span>
              </Link>
            </li>
          ))}
          {res && !res.items.length && <li className="muted">Nada encontrado com esses filtros.</li>}
        </ul>
      )}

      {pages > 1 && (
        <nav className="pager" aria-label="Paginação">
          <button className="pill pill--ghost" disabled={page <= 1} onClick={() => set({ pagina: String(page - 1) })}>Anterior</button>
          <span>Página {page} de {pages}</span>
          <button className="pill pill--ghost" disabled={page >= pages} onClick={() => set({ pagina: String(page + 1) })}>Próxima</button>
        </nav>
      )}
    </div>
  );
}
