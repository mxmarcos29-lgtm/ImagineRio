import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import Spinner from '../components/Spinner';
import { useAdmin } from './AdminApp';

interface Entry { id: number; at: string; user: string; action: string; target: string | null; detail: unknown; canUndo: boolean; undone_at: string | null; undone_by: string | null }

export default function History() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number; items: Entry[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast, changed } = useAdmin();
  const load = useCallback(() => api<{ total: number; items: Entry[] }>(`/admin/audit?page=${page}`).then(setData), [page]);
  useEffect(() => { load(); }, [load]);
  const undo = async (e: Entry) => {
    if (!confirm(`Desfazer "${e.action}" (nº ${e.id}), feita por ${e.user}? Os dados voltam a ser como antes dessa ação.`)) return;
    setBusy(true);
    try {
      await api(`/admin/audit/${e.id}/undo`, { method: 'POST' });
      toast('Ação desfeita.');
      changed();
      await load();
    } catch (ex) { toast((ex as Error).message, 'error'); } finally { setBusy(false); }
  };
  if (!data) return <Spinner />;
  const pages = Math.max(1, Math.ceil(data.total / 50));
  return (
    <div>
      <h1>Histórico de alterações</h1>
      <p className="muted">Toda alteração feita na administração fica registrada aqui. “Desfazer” devolve os dados ao que eram antes daquela ação; se houver alterações mais novas nos mesmos dados, desfaça essas primeiro.</p>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Alvo</th><th>Detalhes</th><th /></tr></thead>
          <tbody>
            {data.items.map((e) => (
              <tr key={e.id}>
                <td data-label="Quando">{new Date(e.at).toLocaleString('pt-BR')}</td>
                <td data-label="Quem">{e.user}</td>
                <td data-label="Ação">{e.action} <span className="muted small">nº {e.id}</span></td>
                <td data-label="Alvo">{e.target}</td>
                <td data-label="Detalhes"><code className="detail">{e.detail ? JSON.stringify(e.detail) : ''}</code></td>
                <td>{e.undone_at ? <span className="tag" title={`por ${e.undone_by} em ${new Date(e.undone_at).toLocaleString('pt-BR')}`}>desfeita</span>
                  : e.canUndo ? <button className="btn btn--small" disabled={busy} onClick={() => undo(e)}>Desfazer</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="pager">
          <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
          <span>Página {page} de {pages}</span>
          <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>Próxima</button>
        </nav>
      )}
    </div>
  );
}
