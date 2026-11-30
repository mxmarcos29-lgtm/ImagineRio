import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import Spinner from '../components/Spinner';

interface Entry { id: number; at: string; user: string; action: string; target: string | null; detail: unknown }

export default function History() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number; items: Entry[] } | null>(null);
  useEffect(() => { api<{ total: number; items: Entry[] }>(`/admin/audit?page=${page}`).then(setData); }, [page]);
  if (!data) return <Spinner />;
  const pages = Math.max(1, Math.ceil(data.total / 50));
  return (
    <div>
      <h1>Histórico de alterações</h1>
      <p className="muted">Toda alteração feita na administração fica registrada aqui, com o valor anterior.</p>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Alvo</th><th>Detalhes</th></tr></thead>
          <tbody>
            {data.items.map((e) => (
              <tr key={e.id}>
                <td data-label="Quando">{new Date(e.at).toLocaleString('pt-BR')}</td>
                <td data-label="Quem">{e.user}</td>
                <td data-label="Ação">{e.action}</td>
                <td data-label="Alvo">{e.target}</td>
                <td data-label="Detalhes"><code className="detail">{e.detail ? JSON.stringify(e.detail) : ''}</code></td>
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
