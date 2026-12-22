import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bars, LineChart, Table, fmt } from '../components/Charts';
import Spinner from '../components/Spinner';
import { api } from '../lib/api';
import { yearSpan } from '../lib/format';
import type { Stats } from '../lib/types';

export default function StatsPage() {
  const [params, setParams] = useSearchParams();
  const [d, setD] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const qs = params.toString();

  useEffect(() => { document.title = 'Estatísticas · Histórias Atlânticas'; return () => { document.title = 'Histórias Atlânticas'; }; }, []);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    api<Stats>(`/stats?${qs}`).then((x) => { if (alive) { setD(x); setError(''); } }).catch((e) => alive && setError(e.message)).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [qs]);

  const set = (k: string, v: string | null) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });

  if (error && !d) return <div className="page page--narrow"><h1>Estatísticas</h1><p className="error">{error}</p></div>;
  if (!d) return <Spinner label="Calculando…" />;

  const [first, last] = d.years;
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const trades = d.trades.filter((t) => t.series.filter((s) => s.n != null).length >= (d.trade ? 1 : 5));
  const few = d.trades.filter((t) => !trades.includes(t));
  const tradeName = d.options.find((o) => o.key === d.trade)?.label;
  const mob = d.mobility.some((m) => m.pct != null);

  return (
    <div className="page">
      <span className="eyebrow">• Estatísticas</span>
      <h1>A saúde no Rio, em números</h1>
      <p className="lead">O que a transcrição do Almanak permite contar e o que ela ainda não permite. Tudo muda conforme a equipe corrige os registros.</p>

      <div className="statbar">
        <label className="select">Ofício
          <select value={d.trade ?? ''} onChange={(e) => set('oficio', e.target.value)}>
            <option value="">Todos os ofícios</option>
            {d.options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </label>
        <label className="select">De
          <select value={d.from} onChange={(e) => set('de', +e.target.value === first ? null : e.target.value)}>{years.filter((y) => y <= d.to).map((y) => <option key={y}>{y}</option>)}</select>
        </label>
        <label className="select">Até
          <select value={d.to} onChange={(e) => set('ate', +e.target.value === last ? null : e.target.value)}>{years.filter((y) => y >= d.from).map((y) => <option key={y}>{y}</option>)}</select>
        </label>
        {qs && <button className="pill pill--ghost" onClick={() => setParams({}, { replace: true })}>Limpar</button>}
      </div>

      <div className={`statbody ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
        <dl className="stats">
          <div><dt>Registros</dt><dd>{fmt(d.totals.entries)}</dd></div>
          <div><dt>Pessoas</dt><dd>{fmt(d.totals.kinds.pessoa ?? 0)}</dd></div>
          <div><dt>Firmas</dt><dd>{fmt(d.totals.kinds.firma ?? 0)}</dd></div>
          <div><dt>Instituições</dt><dd>{fmt(d.totals.kinds.instituicao ?? 0)}</dd></div>
          <div><dt>Logradouros</dt><dd>{fmt(d.totals.streets)}</dd></div>
        </dl>

        {d.to > 1875 && !d.trade && <p className="notice notice--warn">Depois de 1875 só algumas listas foram transcritas. Onde a linha termina, faltam dados: não quer dizer que o ofício acabou.</p>}

        <section className="card" aria-labelledby="h-trades">
          <h2 id="h-trades">{d.trade ? `${tradeName}, ano a ano` : 'Quantos havia em cada ofício'}</h2>
          <p className="muted">Pessoas, firmas e instituições por ano. {!d.trade && 'Cada gráfico tem sua própria escala, então compare as formas, não as alturas. '}Anos sem a lista principal ou com a lista incompleta ficam em branco.</p>
          <div className={d.trade ? '' : 'multiples'}>
            {trades.map((t) => (
              <figure key={t.key} className="multiple">
                {!d.trade && <figcaption><button className="link-btn" onClick={() => set('oficio', t.key)}>{t.label}</button></figcaption>}
                <LineChart label={t.label} height={d.trade ? 240 : 150} compact={!d.trade} points={t.series.map((s) => ({ year: s.year, v: s.n }))} />
                {t.lists.length > 1 && <p className="hint">Listas: {t.spans.map((s) => `${s.label} (${yearSpan(s.from, s.to)})`).join(', ')}.</p>}
              </figure>
            ))}
          </div>
          {few.length > 0 && <p className="hint">Com menos de cinco anos de dados: {few.map((t) => `${t.label} (${t.series.filter((s) => s.n != null).map((s) => `${s.year}: ${s.n}`).join(', ')})`).join('; ')}.</p>}
          {trades.length === 0 && few.length === 0 && <p>Nenhum dado neste período.</p>}
          <Table caption="Quantidade por ofício e ano" head={['Ano', ...d.trades.map((t) => t.label)]}
            rows={(d.trades[0]?.series ?? []).map((s, i) => [String(s.year), ...d.trades.map((t) => t.series[i].n ?? '—')])} />
        </section>

        <div className="statgrid">
          <section className="card" aria-labelledby="h-streets">
            <h2 id="h-streets">Onde estavam</h2>
            <p className="muted">Quantos perfis diferentes passaram por cada rua.</p>
            {d.streets.length ? <Bars items={d.streets.map((s) => ({ key: s.id, label: <Link to={`/local/${s.id}`}>{s.name}</Link>, n: s.n, note: s.current && s.current !== s.name ? `Hoje: ${s.current}` : undefined }))} /> : <p>Nenhum endereço neste período.</p>}
          </section>

          <section className="card" aria-labelledby="h-perm">
            <h2 id="h-perm">Quanto tempo ficaram no Almanak</h2>
            <p className="muted">Em quantos anos diferentes cada perfil aparece.</p>
            <Bars items={d.permanence.map((p) => ({ key: p.label, label: p.label, n: p.n }))} />
            <p className="hint">É um mínimo: um nome escrito de outro jeito pode ter virado outro perfil, e a transcrição acaba antes do Almanak.</p>

            <h2 className="mt">Quem mudou de ofício</h2>
            {d.changes.length ? <Bars items={d.changes.slice(0, 6).map((c) => ({ key: c.text, label: c.text, n: c.n }))} /> : <p>Nenhuma mudança neste período.</p>}
            {d.changes.length > 6 && <Table caption="Mudanças de ofício" head={['Mudança', 'Perfis']} rows={d.changes.map((c) => [c.text, c.n])} />}
          </section>
        </div>

        {mob && (
          <section className="card" aria-labelledby="h-mob">
            <h2 id="h-mob">Quantos mudavam de rua</h2>
            <p className="muted">Entre os que aparecem em dois anos seguidos com endereço, a parte que trocou de rua. Outro número na mesma rua não conta. Anos com menos de 20 casos ficam em branco.</p>
            <LineChart label="Parte que mudou de rua em cada ano" pct height={220} points={d.mobility.map((m) => ({ year: m.year, v: m.pct, detail: `${m.moved} de ${m.pairs}` }))} />
            <Table caption="Mudanças de rua por ano" head={['Ano', 'Mudaram de rua', 'Comparáveis', 'Parte']} rows={d.mobility.map((m) => [String(m.year), m.moved, m.pairs, m.pct == null ? '—' : `${m.pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`])} />
          </section>
        )}

        {d.notes.length > 0 && (
          <section className="card" aria-labelledby="h-notes">
            <h2 id="h-notes">Cuidados ao ler estes números</h2>
            <ul className="plain">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </section>
        )}
        <p className="btn-row"><Link className="pill pill--dark" to="/comparar">Comparar dois anos</Link> <Link className="pill pill--ghost" to="/dados">Baixar os dados</Link></p>
      </div>
    </div>
  );
}
