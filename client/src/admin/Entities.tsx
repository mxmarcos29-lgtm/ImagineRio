import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import Spinner from '../components/Spinner';
import { KIND_LABEL, yearSpan } from '../lib/format';
import type { Profile, Relationship } from '../lib/types';
import { useAdmin } from './AdminApp';
import EntityPicker, { type PickedEntity } from './EntityPicker';

const REL_TYPES: Record<string, string> = { socio: 'Sociedade', sucessao: 'Sucessão', reorganizacao: 'Reorganização de firma', responsavel: 'Responsável / diretor', familia: 'Parentesco', outro: 'Outro' };

function RelRow({ r, onChange }: { r: Relationship; onChange: () => void }) {
  const { toast, changed } = useAdmin();
  const [start, setStart] = useState(String(r.startYear ?? ''));
  const [end, setEnd] = useState(String(r.endYear ?? ''));
  const patch = async (body: Record<string, unknown>) => {
    try {
      await api(`/admin/relationships/${r.id}`, { method: 'PATCH', json: body });
      toast('Vínculo atualizado.');
      changed();
      onChange();
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  return (
    <tr>
      <td data-label="Vínculo">{r.label} <Link to={`/admin/entidades/${r.other.id}`}>{r.other.name}</Link><div className="muted small">{r.evidence}</div></td>
      <td data-label="Tipo"><select value={r.type} onChange={(e) => patch({ type: e.target.value })}>{Object.entries(REL_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
      <td data-label="Anos">
        <input className="year-input" type="number" value={start} onChange={(e) => setStart(e.target.value)} onBlur={() => start !== String(r.startYear ?? '') && patch({ startYear: start ? Number(start) : null })} aria-label="Início" />
        –
        <input className="year-input" type="number" value={end} onChange={(e) => setEnd(e.target.value)} onBlur={() => end !== String(r.endYear ?? '') && patch({ endYear: end ? Number(end) : null })} aria-label="Fim" />
      </td>
      <td data-label="Situação">
        <select value={r.status} onChange={(e) => patch({ status: e.target.value })}>
          <option value="sugerida">sugerida ({Math.round(r.confidence * 100)}%)</option>
          <option value="confirmada">confirmada</option>
          <option value="rejeitada">rejeitada</option>
        </select>
      </td>
      <td><button className="link-btn" onClick={() => patch({ swap: true })} title="Inverter direção do vínculo">⇄ inverter</button></td>
    </tr>
  );
}

function Editor({ id }: { id: string }) {
  const { toast, changed } = useAdmin();
  const nav = useNavigate();
  const [p, setP] = useState<Profile | null>(null);
  const [form, setForm] = useState({ name: '', kind: 'pessoa', notes: '' });
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [splitName, setSplitName] = useState('');
  const [mergeWith, setMergeWith] = useState<PickedEntity | null>(null);
  const [rel, setRel] = useState<{ other: PickedEntity | null; type: string; dir: 'a' | 'b'; start: string; end: string; evidence: string }>({ other: null, type: 'socio', dir: 'a', start: '', end: '', evidence: '' });

  const load = useCallback(() => {
    api<Profile>(`/admin/entities/${id}`).then((x) => {
      setP(x);
      setForm({ name: x.entity.name, kind: x.entity.kind, notes: x.entity.notes || '' });
      setSel(new Set());
    }).catch((e) => toast(e.message, 'error'));
  }, [id, toast]);
  useEffect(() => { load(); }, [load]);

  if (!p) return <Spinner />;

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); toast(msg); changed(); load(); } catch (e) { toast((e as Error).message, 'error'); }
  };

  return (
    <div className="editor">
      <div className="editor__head">
        <h2>{p.entity.name}</h2>
        <div className="btn-row">
          <Link className="btn btn--small" to={`/perfil/${p.entity.slug}`} target="_blank">Perfil público</Link>
          <Link className="btn btn--small" to={`/?e=${p.entity.id}&ano=${p.firstYear ?? ''}`} target="_blank">No mapa</Link>
        </div>
      </div>
      <p className="muted">{yearSpan(p.firstYear, p.lastYear)} · {p.records.length} registros · {p.categories.map((c) => c.short).join(', ')}</p>

      <form className="form card" onSubmit={(e) => { e.preventDefault(); run(() => api(`/admin/entities/${p.entity.id}`, { method: 'PATCH', json: form }), 'Perfil salvo.'); }}>
        <h3>Dados do perfil</h3>
        <div className="form__row">
          <label className="grow">Nome exibido<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Tipo<select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <label>Notas públicas (aparecem no perfil)<textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        <div><button className="btn btn--primary">Salvar</button></div>
      </form>

      <section className="card">
        <h3>Registros</h3>
        <p className="muted small">Selecione registros que pertencem a outra pessoa para separá-los em um novo perfil.</p>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th /><th>Ano</th><th>Categoria</th><th>Nome</th><th>Endereço</th></tr></thead>
            <tbody>
              {p.records.map((r) => (
                <tr key={r.id} className={r.hidden ? 'is-hidden' : ''}>
                  <td><input type="checkbox" aria-label="Selecionar" checked={sel.has(r.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} /></td>
                  <td data-label="Ano">{r.year ?? '—'}</td>
                  <td data-label="Categoria">{r.categoryInfo.short}</td>
                  <td data-label="Nome">{r.name}</td>
                  <td data-label="Endereço">{r.address}{r.locations.some((l) => l.lat == null) && <span className="tag tag--warn">sem local</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {sel.size > 0 && (
          <div className="sugg__form">
            <input className="grow" placeholder="Nome do novo perfil (opcional)" value={splitName} onChange={(e) => setSplitName(e.target.value)} />
            <button className="btn btn--primary" onClick={() => run(async () => {
              const r = await api<{ id: number }>(`/admin/entities/${p.entity.id}/split`, { method: 'POST', json: { recordIds: [...sel], name: splitName || undefined } });
              setSplitName('');
              if (confirm('Novo perfil criado. Abrir agora?')) nav(`/admin/entidades/${r.id}`);
            }, 'Registros separados.')}>Separar {sel.size} registro(s) em novo perfil</button>
          </div>
        )}
      </section>

      <section className="card">
        <h3>Mesclar com outro perfil</h3>
        <p className="muted small">Todos os registros do outro perfil passam para este; o outro perfil é removido.</p>
        {mergeWith ? (
          <div className="sugg__form">
            <span>Mesclar <strong>{mergeWith.name}</strong> neste perfil?</span>
            <button className="btn btn--primary" onClick={() => run(async () => { await api(`/admin/entities/${p.entity.id}/merge`, { method: 'POST', json: { otherId: mergeWith.id } }); setMergeWith(null); }, 'Perfis mesclados.')}>Confirmar</button>
            <button className="btn" onClick={() => setMergeWith(null)}>Cancelar</button>
          </div>
        ) : <EntityPicker exclude={p.entity.id} onPick={setMergeWith} />}
      </section>

      <section className="card">
        <h3>Vínculos ({p.relationships.length})</h3>
        {p.relationships.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Vínculo</th><th>Tipo</th><th>Anos</th><th>Situação</th><th /></tr></thead>
              <tbody>{p.relationships.map((r) => <RelRow key={r.id} r={r} onChange={load} />)}</tbody>
            </table>
          </div>
        )}
        <h4>Adicionar vínculo</h4>
        <form className="form" onSubmit={(e) => {
          e.preventDefault();
          if (!rel.other) return;
          const [a, b] = rel.dir === 'a' ? [p.entity.id, rel.other.id] : [rel.other.id, p.entity.id];
          run(async () => {
            await api('/admin/relationships', { method: 'POST', json: { aId: a, bId: b, type: rel.type, startYear: rel.start ? Number(rel.start) : null, endYear: rel.end ? Number(rel.end) : null, evidence: rel.evidence } });
            setRel({ other: null, type: 'socio', dir: 'a', start: '', end: '', evidence: '' });
          }, 'Vínculo criado.');
        }}>
          {rel.other ? <p>Com: <strong>{rel.other.name}</strong> <button type="button" className="link-btn" onClick={() => setRel({ ...rel, other: null })}>trocar</button></p>
            : <EntityPicker exclude={p.entity.id} placeholder="Buscar a outra pessoa/firma…" onPick={(o) => setRel({ ...rel, other: o })} />}
          <div className="form__row">
            <label>Tipo<select value={rel.type} onChange={(e) => setRel({ ...rel, type: e.target.value })}>{Object.entries(REL_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>Direção
              <select value={rel.dir} onChange={(e) => setRel({ ...rel, dir: e.target.value as 'a' | 'b' })}>
                <option value="a">este perfil → outro (ex.: este é sócio da firma)</option>
                <option value="b">outro → este perfil</option>
              </select>
            </label>
            <label>Início<input type="number" className="year-input" value={rel.start} onChange={(e) => setRel({ ...rel, start: e.target.value })} /></label>
            <label>Fim<input type="number" className="year-input" value={rel.end} onChange={(e) => setRel({ ...rel, end: e.target.value })} /></label>
          </div>
          <label>Evidência / fonte<input value={rel.evidence} onChange={(e) => setRel({ ...rel, evidence: e.target.value })} placeholder="Ex.: anúncio no Almanak de 1858, p. 512" /></label>
          <div><button className="btn btn--primary" disabled={!rel.other}>Adicionar vínculo</button></div>
        </form>
      </section>
    </div>
  );
}

export default function Entities() {
  const { id } = useParams();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [items, setItems] = useState<PickedEntity[]>([]);
  useEffect(() => {
    const t = setTimeout(() => api<{ items: PickedEntity[] }>(`/admin/entities?q=${encodeURIComponent(q)}&limit=60`).then((r) => setItems(r.items)), 200);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="split">
      <aside className="split__list">
        <h1>Perfis e vínculos</h1>
        <input type="search" placeholder="Buscar perfil…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar perfil" />
        <ul className="plist">
          {items.map((i) => (
            <li key={i.id}><button className={String(i.id) === id ? 'is-active' : ''} onClick={() => nav(`/admin/entidades/${i.id}`)}>
              <strong>{i.name}</strong><span className="muted">{yearSpan(i.first, i.last)}</span>
            </button></li>
          ))}
        </ul>
      </aside>
      <div className="split__main">{id ? <Editor key={id} id={id} /> : <p className="empty">Selecione um perfil na lista para editar, mesclar, separar registros ou gerenciar vínculos.</p>}</div>
    </div>
  );
}
