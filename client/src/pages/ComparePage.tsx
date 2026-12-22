import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import CompareMap, { COLORS, mapStatus, type MapStatus } from '../components/CompareMap';
import Spinner from '../components/Spinner';
import { fmt } from '../components/Charts';
import { IconSearch } from '../components/Icons';
import { api } from '../lib/api';
import { fold, plural } from '../lib/format';
import type { CompareItem, CompareStatus, Comparison } from '../lib/types';

const PAGE = 60;
const TABS: MapStatus[] = ['ficou', 'mudou', 'entrou', 'saiu'];
const OTHER: CompareStatus[] = ['outro-oficio', 'sem-endereco', 'incerto'];

export default function ComparePage() {
  const [params, setParams] = useSearchParams();
  const [d, setD] = useState<Comparison | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [n, setN] = useState(PAGE);
  const query = useMemo(() => new URLSearchParams([['a', params.get('a') || '1850'], ['b', params.get('b') || '1870'], ['oficio', params.get('oficio') || '']]).toString(), [params]);
  const tab = params.get('ver');

  useEffect(() => { document.title = 'Comparar anos · Histórias Atlânticas'; return () => { document.title = 'Histórias Atlânticas'; }; }, []);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setSelected(null);
    api<Comparison>(`/compare?${query}`).then((x) => { if (alive) { setD(x); setError(''); } }).catch((e) => alive && setError(e.message)).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [query]);
  useEffect(() => setN(PAGE), [query, tab, q]);

  const set = (o: Record<string, string | null>) => setParams((p) => { const x = new URLSearchParams(p); for (const [k, v] of Object.entries(o)) if (v) x.set(k, v); else x.delete(k); return x; }, { replace: true });

  const sel = tab === 'outros' || TABS.includes(tab as MapStatus) ? tab : null;
  const shown = useMemo(() => (d ? d.items.filter((i) => (sel === 'outros' ? OTHER.includes(i.status) : sel ? mapStatus(i.status) === sel : true)) : []), [d, sel]);
  const mapItems = useMemo(() => shown.filter((i) => mapStatus(i.status)), [shown]);
  const list = useMemo(() => { const f = fold(q.trim()); return f ? shown.filter((i) => fold(`${i.name} ${i.addressA ?? ''} ${i.addressB ?? ''}`).includes(f)) : shown; }, [shown, q]);

  if (error && !d) return <div className="page page--narrow"><h1>Comparar dois anos</h1><p className="error">{error}</p><button className="pill pill--dark" onClick={() => setParams({})}>Voltar a 1850 e 1870</button></div>;
  if (!d) return <Spinner label="Comparando…" />;

  const c = (s: CompareStatus) => d.counts[s] ?? 0;
  const label: Record<CompareStatus, string> = {
    ficou: 'Mesmo endereço', numero: 'Mesma rua, outro número', mudou: 'Mudou de rua', entrou: `Só em ${d.b}`, saiu: `Só em ${d.a}`,
    'outro-oficio': 'Em outro ofício', 'sem-endereco': 'Sem endereço para comparar', incerto: 'Sem como saber',
  };
  const card: Record<MapStatus, { n: number; title: string; sub: string }> = {
    ficou: { n: c('ficou') + c('numero'), title: 'Continuaram na mesma rua', sub: c('numero') ? `${fmt(c('numero'))} com outro número` : 'nos dois anos' },
    mudou: { n: c('mudou'), title: 'Mudaram de rua', sub: `de ${d.a} para ${d.b}` },
    entrou: { n: c('entrou'), title: `Só em ${d.b}`, sub: `não constavam em ${d.a}` },
    saiu: { n: c('saiu'), title: `Só em ${d.a}`, sub: `não constam em ${d.b}` },
  };
  const others = OTHER.reduce((s, k) => s + c(k), 0);
  const picked = d.items.find((i) => i.id === selected);

  return (
    <div className="page">
      <span className="eyebrow">• Comparar anos</span>
      <h1>{d.a} e {d.b}, lado a lado</h1>
      <p className="lead">Quem continuou no mesmo lugar, quem mudou de rua, quem apareceu e quem deixou de constar no Almanak.</p>

      <div className="statbar">
        <label className="select">Primeiro ano
          <select value={d.a} onChange={(e) => set({ a: e.target.value, b: String(d.b) })}>{d.years.filter((y) => y < d.b).map((y) => <option key={y}>{y}</option>)}</select>
        </label>
        <label className="select">Segundo ano
          <select value={d.b} onChange={(e) => set({ a: String(d.a), b: e.target.value })}>{d.years.filter((y) => y > d.a).map((y) => <option key={y}>{y}</option>)}</select>
        </label>
        <label className="select">Ofício
          <select value={d.trade ?? ''} onChange={(e) => set({ oficio: e.target.value })}>
            <option value="">Todos os ofícios</option>
            {d.options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </label>
      </div>

      <div className={`statbody ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
        {(d.onlyA.length > 0 || d.onlyB.length > 0 || d.notes.length > 0) && (
          <div className="notice notice--warn notice--list">
            {d.onlyA.length > 0 && <p><strong>Listas que faltam ou estão incompletas em {d.b}:</strong> {d.onlyA.join(', ')}.</p>}
            {d.onlyB.length > 0 && <p><strong>Listas que faltam ou estão incompletas em {d.a}:</strong> {d.onlyB.join(', ')}.</p>}
            {(d.onlyA.length > 0 || d.onlyB.length > 0) && <p>Quem está só nessas listas aparece como “Sem como saber”.</p>}
            {d.notes.map((x) => <p key={x}>{x}</p>)}
          </div>
        )}

        <div className="cmpcards" role="group" aria-label="Filtrar por situação">
          {TABS.map((k) => (
            <button key={k} className={`cmpcard ${sel === k ? 'is-on' : ''}`} aria-pressed={sel === k} onClick={() => { setSelected(null); set({ ver: sel === k ? null : k }); }}>
              <span className="cmpcard__title"><i className={k === 'saiu' ? 'is-hollow' : ''} style={{ '--c': COLORS[k] } as React.CSSProperties} />{card[k].title}</span>
              <strong>{fmt(card[k].n)}</strong>
              <small>{card[k].sub}</small>
            </button>
          ))}
        </div>

        <CompareMap items={mapItems} selected={selected} onSelect={setSelected} />
        {picked ? (
          <div className="cmppick" role="status">
            <div><strong>{picked.name}</strong> <span className="tag">{label[picked.status]}</span><br /><Change it={picked} d={d} /></div>
            <div className="btn-row"><Link className="pill pill--dark pill--sm" to={`/perfil/${picked.slug}`}>Abrir perfil</Link><button className="pill pill--ghost pill--sm" onClick={() => setSelected(null)}>Limpar</button></div>
          </div>
        ) : <p className="hint">Círculo vazado: onde estava em {d.a}. Círculo cheio: onde está em {d.b}. A linha liga os dois endereços de quem mudou de rua. Toque em um ponto para destacá-lo.</p>}

        <section className="card mt" aria-labelledby="h-list">
          <div className="card__head">
            <h2 id="h-list">{sel === 'outros' ? 'Fora da comparação' : sel ? card[sel as MapStatus].title : 'Todos'} ({fmt(list.length)})</h2>
            <span className="btn-row">
              {sel && <button className="link-btn" onClick={() => set({ ver: null })}>Ver todos</button>}
              {others > 0 && sel !== 'outros' && <button className="link-btn" onClick={() => set({ ver: 'outros' })}>{plural(others, 'caso', 'casos')} fora da comparação</button>}
            </span>
          </div>
          <label className="search search--inline"><IconSearch width={18} /><span className="sr-only">Buscar na lista</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nome ou rua" /></label>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th scope="col">Nome</th><th scope="col">Situação</th><th scope="col">{d.a}</th><th scope="col">{d.b}</th></tr></thead>
              <tbody>
                {list.slice(0, n).map((i) => {
                  const st = mapStatus(i.status);
                  return (
                    <tr key={i.id}>
                      <td data-label="Nome"><Link to={`/perfil/${i.slug}`}>{i.name}</Link></td>
                      <td data-label="Situação"><span className="cmpst">{st && <i className={st === 'saiu' ? 'is-hollow' : ''} style={{ '--c': COLORS[st] } as React.CSSProperties} />}{label[i.status]}</span></td>
                      <td data-label={String(d.a)}>{i.addressA ?? '—'}</td>
                      <td data-label={String(d.b)}>{i.addressB ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {list.length === 0 && <p>Ninguém com esses filtros.</p>}
          {list.length > n && <button className="pill pill--ghost" onClick={() => setN(n + PAGE)}>Mostrar mais ({fmt(list.length - n)})</button>}
        </section>
        <p className="hint">Uma pessoa é reconhecida pelo nome. Se ele foi escrito de outro jeito em um dos anos e os perfis não foram unidos, ela aparece como uma saída e uma entrada.</p>
      </div>
    </div>
  );
}

function Change({ it, d }: { it: CompareItem; d: Comparison }) {
  return <span className="muted">{d.a}: {it.addressA || 'não consta'} · {d.b}: {it.addressB || 'não consta'}</span>;
}
