import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import Spinner from '../components/Spinner';
import { IconClose } from '../components/Icons';
import { useAdmin } from './AdminApp';
import EntityPicker, { type PickedEntity } from './EntityPicker';

interface Rec {
  id: number; source_id: string; category: string; year: number | null; name: string; address: string; ad: string; reference: string; notes: string;
  orig_name: string; orig_address: string; orig_year: number | null; entity_id: number; entity_name: string; entity_slug: string; hidden: number; unlocated: number;
}

export function RecordEditor({ rec, onClose, onSaved, categories }: { rec: Rec; onClose: () => void; onSaved: () => void; categories: string[] }) {
  const { toast, changed } = useAdmin();
  const [f, setF] = useState({ ...rec, year: rec.year ?? '' });
  const [entity, setEntity] = useState<{ id: number | 'novo'; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (k: keyof Rec, label: string, multiline = false) => (
    <label>{label}
      {multiline
        ? <textarea rows={3} value={String(f[k] ?? '')} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
        : <input value={String(f[k] ?? '')} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}
    </label>
  );
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/admin/records/${rec.id}`, {
        method: 'PATCH',
        json: { name: f.name, address: f.address, year: f.year, category: f.category, ad: f.ad, reference: f.reference, notes: f.notes, hidden: !!f.hidden, ...(entity ? { entityId: entity.id } : {}) },
      });
      toast('Registro salvo.');
      changed();
      onSaved();
    } catch (ex) {
      toast((ex as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="drawer" role="dialog" aria-label="Editar registro">
      <div className="drawer__panel">
        <div className="drawer__head">
          <h2>Editar registro</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar"><IconClose /></button>
        </div>
        <form className="form drawer__body" onSubmit={save}>
          <p className="muted">Origem: planilha “{rec.source_id.split(':')[0]}”, linha {rec.source_id.split(':')[1]}</p>
          <div className="orig">
            <strong>Transcrição original</strong>
            <div>{rec.orig_year ?? '—'} · {rec.orig_name} · {rec.orig_address}</div>
          </div>
          {field('name', 'Nome')}
          {field('address', 'Endereço')}
          <div className="form__row">
            <label>Ano<input type="number" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })} /></label>
            <label>Categoria
              <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{categories.map((c) => <option key={c}>{c}</option>)}</select>
            </label>
          </div>
          {field('ad', 'Anúncio', true)}
          {field('reference', 'Referência')}
          {field('notes', 'Observações da equipe', true)}
          <label className="switch"><input type="checkbox" checked={!!f.hidden} onChange={(e) => setF({ ...f, hidden: e.target.checked ? 1 : 0 })} /><span>Ocultar do site (registro inválido ou duplicado)</span></label>
          <fieldset>
            <legend>Perfil</legend>
            <p>Atual: <Link to={`/admin/entidades/${rec.entity_id}`}>{rec.entity_name}</Link></p>
            {entity ? (
              <p>Mover para: <strong>{entity.id === 'novo' ? 'um novo perfil' : entity.name}</strong> <button type="button" className="link-btn" onClick={() => setEntity(null)}>desfazer</button></p>
            ) : (
              <>
                <EntityPicker exclude={rec.entity_id} placeholder="Mover para outro perfil…" onPick={(e: PickedEntity) => setEntity({ id: e.id, name: e.name })} />
                <button type="button" className="link-btn" onClick={() => setEntity({ id: 'novo', name: '' })}>ou separar em um novo perfil</button>
              </>
            )}
          </fieldset>
          <div className="btn-row">
            <button type="button" className="btn" onClick={onClose}>Cancelar</button>
            <button className="btn btn--primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Records() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<{ total: number; items: Rec[] } | null>(null);
  const [cats, setCats] = useState<string[]>([]);
  const [edit, setEdit] = useState<Rec | null>(null);
  const [text, setText] = useState(params.get('q') || '');
  const q = params.get('q') || '';
  const cat = params.get('cat') || '';
  const year = params.get('ano') || '';
  const filter = params.get('filtro') || '';
  const page = Number(params.get('pagina')) || 1;

  const set = (ch: Record<string, string>) => {
    const n = new URLSearchParams(params);
    for (const [k, v] of Object.entries(ch)) { if (v) n.set(k, v); else n.delete(k); }
    setParams(n, { replace: true });
  };
  const load = useCallback(() => {
    api<{ total: number; items: Rec[] }>(`/admin/records?q=${encodeURIComponent(q)}&cat=${encodeURIComponent(cat)}&year=${year}&filter=${filter}&page=${page}&limit=50`).then(setData);
  }, [q, cat, year, filter, page]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api<{ key: string }[]>('/admin/categories').then((c) => setCats(c.map((x) => x.key))); }, []);
  useEffect(() => { const t = setTimeout(() => { if (text !== q) set({ q: text, pagina: '' }); }, 300); return () => clearTimeout(t); }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  const pages = data ? Math.max(1, Math.ceil(data.total / 50)) : 1;
  return (
    <div>
      <h1>Registros</h1>
      <p className="muted">Todas as linhas da planilha. Clique em um registro para corrigir nome, endereço, ano ou mudar o perfil a que pertence. A transcrição original é sempre preservada.</p>
      <div className="toolbar">
        <input type="search" placeholder="Buscar nome, endereço, anúncio…" value={text} onChange={(e) => setText(e.target.value)} aria-label="Buscar" />
        <select value={cat} onChange={(e) => set({ cat: e.target.value, pagina: '' })} aria-label="Categoria"><option value="">Todas as categorias</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
        <input type="number" placeholder="Ano" className="year-input" value={year} onChange={(e) => set({ ano: e.target.value, pagina: '' })} aria-label="Ano" />
        <select value={filter} onChange={(e) => set({ filtro: e.target.value, pagina: '' })} aria-label="Filtro">
          <option value="">Todos</option>
          <option value="editados">Corrigidos</option>
          <option value="sem-local">Sem localização</option>
          <option value="ambigua">Rua incerta (homônimas)</option>
          <option value="ocultos">Ocultos</option>
        </select>
      </div>
      {!data ? <Spinner /> : (
        <>
          <p className="muted">{data.total.toLocaleString('pt-BR')} registros</p>
          <div className="table-wrap">
            <table className="table table--click">
              <thead><tr><th>Ano</th><th>Categoria</th><th>Nome</th><th>Endereço</th><th>Perfil</th></tr></thead>
              <tbody>
                {data.items.map((r) => {
                  const edited = r.name !== r.orig_name || r.address !== r.orig_address || r.year !== r.orig_year;
                  return (
                    <tr key={r.id} onClick={() => setEdit(r)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEdit(r)} className={r.hidden ? 'is-hidden' : ''}>
                      <td data-label="Ano">{r.year ?? '—'}</td>
                      <td data-label="Categoria">{r.category}</td>
                      <td data-label="Nome">{r.name}{edited && <span className="tag tag--ok">corrigido</span>}{r.hidden ? <span className="tag">oculto</span> : null}</td>
                      <td data-label="Endereço">{r.address}{r.unlocated > 0 && <span className="tag tag--warn" title="Parte do endereço não foi localizada">sem local</span>}</td>
                      <td data-label="Perfil">{r.entity_name}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <nav className="pager">
              <button className="btn" disabled={page <= 1} onClick={() => set({ pagina: String(page - 1) })}>Anterior</button>
              <span>Página {page} de {pages}</span>
              <button className="btn" disabled={page >= pages} onClick={() => set({ pagina: String(page + 1) })}>Próxima</button>
            </nav>
          )}
        </>
      )}
      {edit && <RecordEditor rec={edit} categories={cats} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}
