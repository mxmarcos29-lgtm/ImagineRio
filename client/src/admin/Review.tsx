import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import Spinner from '../components/Spinner';
import { IconCheck, IconX } from '../components/Icons';
import { yearSpan } from '../lib/format';
import { useAdmin } from './AdminApp';
import { TYPE_INFO } from './Dashboard';

interface EntSum {
  id: number; slug: string; name: string; kind: string; firstYear: number | null; lastYear: number | null; records: number;
  categories: string[]; names: string[]; sample: { id: number; year: number; category: string; name: string; address: string }[];
}
interface Sugg {
  id: number; type: string; title: string; confidence: number; status: string; resolution: string | null; resolved_by: string | null; resolved_at: string | null;
  payload: Record<string, unknown>;
  a?: EntSum | null; b?: EntSum | null;
  clues?: { years: number; places: number; apart: number };
  relationship?: { id: number; type: string; start_year: number | null; end_year: number | null; evidence: string; a: EntSum; b: EntSum; labelA: string };
  records?: { id: number; year: number | null; category: string; name: string; address: string; ad: string; reference: string }[];
  street?: { id: string; name: string; current_name: string };
  examples?: { id: number; year: number; name: string; address: string }[];
  entity?: EntSum;
}

const REL_TYPES: Record<string, string> = { socio: 'Sociedade (sócio de)', sucessao: 'Sucessão', reorganizacao: 'Reorganização de firma', responsavel: 'Responsável / diretor', familia: 'Parentesco', outro: 'Outro' };

function Conf({ v }: { v: number }) {
  const lvl = v >= 0.8 ? 'alta' : v >= 0.6 ? 'media' : 'baixa';
  return <span className={`conf conf--${lvl}`} title="Confiança da detecção automática">confiança {lvl} ({Math.round(v * 100)}%)</span>;
}

function EntityBox({ e, shared, title }: { e: EntSum | null | undefined; shared?: string | null; title?: string }) {
  const [more, setMore] = useState(false);
  if (!e) return <div className="ebox ebox--gone">Perfil já foi mesclado ou removido.</div>;
  const rows = more ? e.sample : e.sample.slice(0, 5);
  return (
    <div className="ebox">
      {title && <div className="ebox__title">{title}</div>}
      <Link to={`/admin/entidades/${e.id}`} className="ebox__name">{e.name}</Link>
      <div className="muted">{e.categories.join(' · ')} · {yearSpan(e.firstYear, e.lastYear)} · {e.records} registro(s)</div>
      {e.names.length > 1 && <div className="ebox__names">Grafias: {e.names.join(' | ')}</div>}
      <table className="mini">
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={shared && r.address && shared.split(',')[1] && r.address.includes(shared.split(',')[1].trim()) ? 'hl' : ''}>
              <td>{r.year}</td><td>{r.name}</td><td>{r.address}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {e.sample.length > 5 && <button className="link-btn" onClick={() => setMore((m) => !m)}>{more ? 'menos' : `+${e.sample.length - 5} registros`}</button>}
    </div>
  );
}

/** Indícios a favor e contra a mesclagem, para decidir sem ler todas as linhas. */
function Clues({ c }: { c: NonNullable<Sugg['clues']> }) {
  return (
    <p className="clues">
      {c.places > 0 && <span className="tag tag--ok">{c.places} endereço{c.places > 1 ? 's' : ''} em comum</span>}
      {c.years === 0 && <span className="tag tag--ok">nunca aparecem no mesmo ano</span>}
      {c.apart > 0 && <span className="tag tag--warn">{c.apart} ano{c.apart > 1 ? 's' : ''} na mesma lista, em ruas diferentes</span>}
      {c.places === 0 && <span className="tag tag--maybe">nenhum endereço em comum</span>}
    </p>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function SuggestionCard({ s, selected, active, onFocus, onToggle, onDone, streets }: { s: Sugg; selected: boolean; active: boolean; onFocus: () => void; onToggle: () => void; onDone: (undo: number[], msg: string) => Promise<void>; streets: { id: string; name: string }[] }) {
  const { toast } = useAdmin();
  const [busy, setBusy] = useState(false);
  const p = s.payload as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const [keep, setKeep] = useState<number>((p.a ?? p.keep) as number);
  const [name, setName] = useState('');
  const [start, setStart] = useState<string>(String(s.relationship?.start_year ?? ''));
  const [end, setEnd] = useState<string>(String(s.relationship?.end_year ?? ''));
  const [relType, setRelType] = useState(s.relationship?.type ?? 'socio');
  const [value, setValue] = useState<string>(String(p.to ?? ''));
  const [streetId, setStreetId] = useState<string>(String(p.street_id ?? ''));
  const [note, setNote] = useState('');
  const pending = s.status === 'pendente';

  const act = async (action: 'approve' | 'reject', body: Record<string, unknown> = {}) => {
    setBusy(true);
    try {
      const res = await api<{ undo: number[] }>(`/admin/suggestions/${s.id}/${action}`, { method: 'POST', json: body });
      await onDone(res.undo, action === 'approve' ? 'Sugestão aplicada.' : 'Sugestão rejeitada.');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  let body: React.ReactNode = null;
  let actions: React.ReactNode = null;

  if (s.type === 'duplicata') {
    const kept = keep === p.a ? s.a : s.b;
    body = (
      <>
        <p className="muted">Motivo: {String(p.reason)}{p.shared ? <> · endereço em comum: <strong>{String(p.shared).replace(/^[a-z-]+, /, (m) => m)}</strong></> : null}</p>
        {s.clues && <Clues c={s.clues} />}
        <div className="compare">
          <EntityBox e={s.a} shared={p.shared as string} title="A" />
          <EntityBox e={s.b} shared={p.shared as string} title="B" />
        </div>
      </>
    );
    actions = pending && s.a && s.b && (
      <div className="sugg__form">
        <fieldset className="inline">
          <legend>Manter o nome de</legend>
          <label className="radio"><input type="radio" data-key="1" checked={keep === p.a} onChange={() => setKeep(p.a)} /> A</label>
          <label className="radio"><input type="radio" data-key="2" checked={keep === p.b} onChange={() => setKeep(p.b)} /> B</label>
        </fieldset>
        <input className="grow" placeholder={`Nome final (padrão: ${kept?.name ?? ''})`} value={name} onChange={(e) => setName(e.target.value)} />
        <button data-key="a" className="btn btn--primary" disabled={busy} onClick={() => act('approve', { keep, name: name || undefined })}><IconCheck width={16} /> Mesclar</button>
        <button data-key="r" className="btn" disabled={busy} onClick={() => act('reject')}><IconX width={16} /> São diferentes</button>
      </div>
    );
  } else if (s.type === 'vinculo' && s.relationship) {
    const r = s.relationship;
    body = (
      <>
        <p className="relline"><strong>{r.a?.name}</strong> <span className="muted">— {REL_TYPES[r.type] || r.type} →</span> <strong>{r.b?.name}</strong></p>
        <p className="muted">{r.evidence}</p>
        <div className="compare">
          <EntityBox e={r.a} />
          <EntityBox e={r.b} />
        </div>
      </>
    );
    actions = pending && (
      <div className="sugg__form">
        <label>Tipo <select value={relType} onChange={(e) => setRelType(e.target.value)}>{Object.entries(REL_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Início <input type="number" className="year-input" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label>Fim <input type="number" className="year-input" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        <button data-key="a" className="btn btn--primary" disabled={busy} onClick={() => act('approve', { relType, startYear: start ? Number(start) : null, endYear: end ? Number(end) : null })}><IconCheck width={16} /> Confirmar vínculo</button>
        <button data-key="r" className="btn" disabled={busy} onClick={() => act('reject')}><IconX width={16} /> Não há vínculo</button>
      </div>
    );
  } else if (s.type === 'ano') {
    body = (
      <table className="mini">
        <thead><tr><th>Ano</th><th>Nome</th><th>Endereço</th><th>Referência</th></tr></thead>
        <tbody>{(s.records || []).slice(0, 12).map((r) => <tr key={r.id}><td>{r.year ?? '—'}</td><td>{r.name}</td><td>{r.address}</td><td>{r.reference}</td></tr>)}</tbody>
      </table>
    );
    actions = pending && (
      <div className="sugg__form">
        <label>Novo ano <input type="number" className="year-input" value={value} onChange={(e) => setValue(e.target.value)} /></label>
        <button data-key="a" className="btn btn--primary" disabled={busy} onClick={() => act('approve', { value })}><IconCheck width={16} /> Corrigir {(s.records || []).length > 1 ? `os ${(p.records as number[]).length} registros` : 'o registro'}</button>
        <button data-key="r" className="btn" disabled={busy} onClick={() => act('reject')}><IconX width={16} /> Manter como está</button>
      </div>
    );
  } else if (s.type === 'repetido') {
    const copied = !!p.hide; // lista inteira copiada: oculta todas
    body = (
      <table className="mini">
        <thead><tr><th>{copied ? '' : 'Manter'}</th><th>Nome</th><th>Endereço</th><th>Anúncio</th><th>Referência</th></tr></thead>
        <tbody>{(s.records || []).map((r) => (
          <tr key={r.id}>
            <td>{!copied && <input type="radio" name={`keep-${s.id}`} aria-label={`Manter ${r.name}`} disabled={!pending} checked={keep === r.id} onChange={() => setKeep(r.id)} />}</td>
            <td>{r.name}</td><td>{r.address}</td><td>{r.ad}</td><td>{r.reference}</td>
          </tr>
        ))}</tbody>
      </table>
    );
    actions = pending && (
      <div className="sugg__form">
        <button data-key="a" className="btn btn--primary" disabled={busy} onClick={() => act('approve', copied ? {} : { keep })}><IconCheck width={16} /> {copied ? 'Ocultar estas cópias' : 'Ocultar as repetidas'}</button>
        <button data-key="r" className="btn" disabled={busy} onClick={() => act('reject')}><IconX width={16} /> São registros distintos</button>
      </div>
    );
  } else if (s.type === 'logradouro') {
    body = (
      <>
        <p>Grafia encontrada: <strong>“{String(p.street_text)}”</strong> ({String(p.count)} ocorrência{Number(p.count) > 1 ? 's' : ''}) → associada a <strong>{s.street?.name}</strong>{s.street?.current_name ? <span className="muted"> (hoje {s.street.current_name})</span> : null}</p>
        <ul className="examples">{(s.examples || []).map((x) => <li key={x.id}>{x.year} · {x.name} · <em>{x.address}</em></li>)}</ul>
      </>
    );
    actions = pending && (
      <div className="sugg__form">
        <label>Logradouro <select value={streetId} onChange={(e) => setStreetId(e.target.value)}>{streets.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}</select></label>
        <button data-key="a" className="btn btn--primary" disabled={busy} onClick={() => act('approve', { streetId })}><IconCheck width={16} /> Confirmar associação</button>
        <button data-key="r" className="btn" disabled={busy} onClick={() => act('reject')}><IconX width={16} /> Não é esta rua</button>
      </div>
    );
  } else if (s.type === 'relato') {
    body = (
      <>
        {s.entity && <p>Sobre: <Link to={`/admin/entidades/${s.entity.id}`}>{s.entity.name}</Link> · <Link to={`/perfil/${s.entity.slug}`} target="_blank">ver perfil público</Link></p>}
        <blockquote className="report">{String(p.message)}</blockquote>
        {p.contact ? <p className="muted">Contato: {String(p.contact)}</p> : null}
      </>
    );
    actions = pending && (
      <div className="sugg__form">
        <input className="grow" placeholder="Nota (opcional): o que foi feito" value={note} onChange={(e) => setNote(e.target.value)} />
        <button data-key="a" className="btn btn--primary" disabled={busy} onClick={() => act('approve', { note })}><IconCheck width={16} /> Marcar como resolvido</button>
        <button data-key="r" className="btn" disabled={busy} onClick={() => act('reject', { note })}><IconX width={16} /> Descartar</button>
      </div>
    );
  }

  return (
    <article className={`card sugg ${busy ? 'is-busy' : ''} ${active ? 'is-active' : ''}`} data-active={active || undefined} tabIndex={-1} aria-label={s.title} onFocusCapture={onFocus} onMouseDown={onFocus}>
      <header className="sugg__head">
        {pending && s.type !== 'relato' && <input type="checkbox" data-key="x" aria-label="Selecionar" checked={selected} onChange={onToggle} />}
        <h3>{s.title}</h3>
        <Conf v={s.confidence} />
      </header>
      {body}
      {pending ? actions : <p className="muted">Resolvida ({s.status}) por {s.resolved_by || '—'} em {s.resolved_at ? new Date(s.resolved_at).toLocaleString('pt-BR') : '—'}{s.resolution ? `: ${s.resolution}` : ''}</p>}
    </article>
  );
}

export default function Review() {
  const [params, setParams] = useSearchParams();
  const type = params.get('tipo') || 'duplicata';
  const status = params.get('status') || 'pendente';
  const page = Number(params.get('pagina')) || 1;
  const conf = params.get('confianca') || '';
  const limit = params.get('por') === '50' ? 50 : 15;
  const [q, setQ] = useState('');
  const [data, setData] = useState<{ total: number; counts: Record<string, number>; items: Sugg[] } | null>(null);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [streets, setStreets] = useState<{ id: string; name: string }[]>([]);
  const { toast, changed } = useAdmin();
  const [cur, setCur] = useState(0);
  const [keys, setKeys] = useState(() => { try { return localStorage.getItem('ha_atalhos') !== '0'; } catch { return true; } });
  const listRef = useRef<HTMLDivElement>(null);
  const follow = useRef(false); // levar o foco ao cartão atual depois de atualizar a lista
  const undoing = useRef(false);

  const set = useCallback((ch: Record<string, string>) => {
    setParams((prev) => {
      const n = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(ch)) { if (v) n.set(k, v); else n.delete(k); }
      return n;
    });
  }, [setParams]);

  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const d = await api<{ total: number; counts: Record<string, number>; items: Sugg[] }>(`/admin/suggestions?type=${type}&status=${status}&page=${page}&limit=${limit}&conf=${conf}&q=${encodeURIComponent(q)}`);
      if (mine !== seq.current) return; // chegou uma resposta mais nova antes
      if (!d.items.length && page > 1) return set({ pagina: String(Math.max(1, Math.ceil(d.total / limit))) });
      setData(d);
      setSel(new Set());
      setCur((c) => Math.min(c, Math.max(0, d.items.length - 1)));
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }, [type, status, page, q, conf, limit, set, toast]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setCur(0); }, [type, status, page, q, conf, limit]);

  // ---- desfazer a última decisão (ou o último lote)
  const last = useRef<number[]>([]);
  const undoLast = useCallback(async () => {
    if (undoing.current || !last.current.length) return;
    undoing.current = true;
    const ids = last.current;
    last.current = [];
    try {
      const r = await api<{ ok: number; error: string | null }>('/admin/audit/undo', { method: 'POST', json: { ids } });
      if (r.error) toast(`${plural(r.ok, 'decisão desfeita', 'decisões desfeitas')}. ${r.error}`, 'error');
      else toast(r.ok > 1 ? `${r.ok} decisões desfeitas.` : 'Decisão desfeita.');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      changed();
      await load();
      undoing.current = false;
    }
  }, [changed, load, toast]);
  // o aviso na tela chama sempre a versão atual
  const undoRef = useRef(undoLast);
  undoRef.current = undoLast;

  const done = async (undo: number[], msg: string, kind: 'ok' | 'error' = 'ok') => {
    last.current = undo;
    follow.current = true;
    toast(msg, kind, undo.length ? () => void undoRef.current() : undefined);
    changed();
    await load();
  };

  // ---- teclado
  useEffect(() => {
    if (!keys || status !== 'pendente') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (t.closest('select, textarea, [contenteditable], dialog, input:not([type=checkbox]):not([type=radio])')) return;
      const k = e.key.toLowerCase();
      const n = data?.items.length ?? 0;
      if (k === 'j' || k === 'k') {
        follow.current = true;
        setCur((c) => Math.max(0, Math.min(n - 1, c + (k === 'j' ? 1 : -1))));
      } else if (k === 'z') void undoRef.current();
      else if (['a', 'r', 'x', '1', '2'].includes(k)) listRef.current?.querySelector<HTMLElement>(`[data-active] [data-key="${k}"]`)?.click();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keys, status, data]);
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    const el = listRef.current?.querySelector<HTMLElement>('[data-active]');
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'start' });
  }, [cur, data]);

  useEffect(() => { if (type === 'logradouro' && !streets.length) api<{ id: string; name: string }[]>('/admin/streets').then(setStreets); }, [type, streets.length]);

  const bulk = async (action: 'approve' | 'reject') => {
    if (!sel.size) return;
    if (!confirm(`${action === 'approve' ? 'Aprovar' : 'Rejeitar'} ${sel.size} sugestão(ões)?${type === 'duplicata' && action === 'approve' ? '\nNas mesclagens, será mantido o nome do perfil A.' : ''}`)) return;
    try {
      const r = await api<{ ok: number; errors: string[]; undo: number[] }>('/admin/suggestions/bulk', { method: 'POST', json: { ids: [...sel], action } });
      await done(r.undo, `${plural(r.ok, 'sugestão processada', 'sugestões processadas')}.${r.errors.length ? ` ${r.errors.length} com erro: ${r.errors[0]}` : ''}`, r.errors.length ? 'error' : 'ok');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / limit)) : 1;

  return (
    <div>
      <h1>Revisão</h1>
      <div className="seg" role="tablist" aria-label="Tipo de sugestão">
        {Object.entries(TYPE_INFO).map(([k, v]) => (
          <button key={k} role="tab" aria-selected={type === k} className={`seg__btn ${type === k ? 'is-active' : ''}`} onClick={() => set({ tipo: k, pagina: '', confianca: '' })}>
            {v.label} <span className="badge badge--soft">{data?.counts[k] ?? 0}</span>
          </button>
        ))}
      </div>
      <p className="muted">{TYPE_INFO[type]?.help}</p>
      <div className="toolbar">
        <select value={status} onChange={(e) => set({ status: e.target.value === 'pendente' ? '' : e.target.value, pagina: '' })} aria-label="Situação">
          <option value="pendente">Pendentes</option>
          <option value="aprovada">Aprovadas</option>
          <option value="rejeitada">Rejeitadas</option>
        </select>
        {type !== 'relato' && (
          <select value={conf} onChange={(e) => set({ confianca: e.target.value, pagina: '' })} aria-label="Confiança">
            <option value="">Qualquer confiança</option>
            <option value="alta">Confiança alta (80% ou mais)</option>
            <option value="media">Confiança média (60 a 79%)</option>
            <option value="baixa">Confiança baixa (menos de 60%)</option>
          </select>
        )}
        <select value={String(limit)} onChange={(e) => set({ por: e.target.value === '50' ? '50' : '', pagina: '' })} aria-label="Itens por página">
          <option value="15">15 por página</option>
          <option value="50">50 por página</option>
        </select>
        <input type="search" placeholder="Filtrar pelo título…" value={q} onChange={(e) => { setQ(e.target.value); if (page > 1) set({ pagina: '' }); }} aria-label="Filtrar" />
        {status === 'pendente' && type !== 'relato' && data && data.items.length > 0 && (
          <div className="bulkbar">
            <label className="radio"><input type="checkbox" checked={sel.size === data.items.length} onChange={(e) => setSel(e.target.checked ? new Set(data.items.map((i) => i.id)) : new Set())} /> Selecionar página</label>
            <button className="btn btn--small" disabled={!sel.size} onClick={() => bulk('approve')}>Aprovar selecionadas ({sel.size})</button>
            <button className="btn btn--small" disabled={!sel.size} onClick={() => bulk('reject')}>Rejeitar selecionadas</button>
          </div>
        )}
      </div>
      {status === 'pendente' && (
        <div className="keys">
          <label className="radio"><input type="checkbox" checked={keys} onChange={(e) => { setKeys(e.target.checked); try { localStorage.setItem('ha_atalhos', e.target.checked ? '1' : '0'); } catch { /* sem armazenamento */ } }} /> Atalhos de teclado</label>
          {keys && <span className="keys__list"><kbd>J</kbd> próxima <kbd>K</kbd> anterior <kbd>A</kbd> aprovar <kbd>R</kbd> rejeitar {type === 'duplicata' && <><kbd>1</kbd>/<kbd>2</kbd> nome de A ou B </>}<kbd>X</kbd> selecionar <kbd>Z</kbd> desfazer</span>}
          {data && <span className="muted">{plural(data.total, 'pendente', 'pendentes')}{conf || q ? ' com estes filtros' : ''}</span>}
        </div>
      )}
      {!data ? <Spinner /> : data.items.length === 0 ? <p className="empty">Nada por aqui. 🎉</p> : (
        <div className="sugg-list" ref={listRef}>
          {data.items.map((s, i) => (
            <SuggestionCard key={s.id} s={s} streets={streets} selected={sel.has(s.id)} active={i === cur && status === 'pendente'} onFocus={() => setCur(i)}
              onToggle={() => setSel((prev) => { const n = new Set(prev); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })}
              onDone={done} />
          ))}
        </div>
      )}
      {pages > 1 && (
        <nav className="pager">
          <button className="btn" disabled={page <= 1} onClick={() => set({ pagina: String(page - 1) })}>Anterior</button>
          <span>Página {page} de {pages}</span>
          <button className="btn" disabled={page >= pages} onClick={() => set({ pagina: String(page + 1) })}>Próxima</button>
        </nav>
      )}
    </div>
  );
}
