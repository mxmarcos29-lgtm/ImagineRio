import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import Spinner from '../components/Spinner';
import { useAdmin } from './AdminApp';

interface Account { id: number; email: string; name: string; created_at: string | null; requested_at: string | null; link_expires: string | null }
const day = (s: string | null) => (s ? new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

export default function Accounts() {
  const { toast, refreshCounts } = useAdmin();
  const [items, setItems] = useState<Account[] | null>(null);
  const [q, setQ] = useState('');
  const [link, setLink] = useState<{ user: Account; url: string; expires: string } | null>(null);

  const load = useCallback(() => {
    api<{ items: Account[] }>('/admin/users').then((r) => setItems(r.items)).catch((e) => toast(e.message, 'error'));
  }, [toast]);
  useEffect(load, [load]);

  const generate = async (u: Account) => {
    try {
      const r = await api<{ token: string; expires: string }>(`/admin/users/${u.id}/reset-link`, { method: 'POST' });
      setLink({ user: u, url: `${window.location.origin}/nova-senha#${r.token}`, expires: r.expires });
      load();
      refreshCounts();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link!.url);
      toast('Link copiado.');
    } catch {
      toast('Não foi possível copiar. Selecione o link e copie.', 'error');
    }
  };
  const mail = (l: NonNullable<typeof link>) => `mailto:${encodeURIComponent(l.user.email)}?subject=${encodeURIComponent('Nova senha — Histórias Atlânticas')}&body=${encodeURIComponent(
    `Olá, ${l.user.name}.\n\nRecebemos um pedido para recuperar a senha da sua conta. Para criar uma nova, abra o link abaixo até ${day(l.expires)}:\n\n${l.url}\n\nSe não foi você que pediu, ignore esta mensagem: sua senha continua a mesma.`)}`;

  const list = (items || []).filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <h1>Contas de visitantes</h1>
      <p className="muted">Quando alguém esquece a senha, o pedido aparece aqui. Gere um link de uso único e envie <strong>somente para o e-mail da conta</strong>: é isso que garante que ele chegue à pessoa certa. Contas da equipe são recuperadas com o comando descrito no README ou pela opção 5 do testar.bat.</p>
      {link && (
        <div className="card resetlink" role="status">
          <h2>Link para {link.user.name}</h2>
          <p>Vale até {day(link.expires)}, uma única vez. Ele não será mostrado de novo.</p>
          <input readOnly aria-label="Link de recuperação" value={link.url} onFocus={(e) => e.target.select()} />
          <div className="btn-row mt">
            <a className="btn btn--primary" href={mail(link)}>Escrever e-mail</a>
            <button className="btn" onClick={copy}>Copiar link</button>
            <button className="btn" onClick={() => setLink(null)}>Fechar</button>
          </div>
        </div>
      )}
      <div className="toolbar"><input type="search" placeholder="Nome ou e-mail…" aria-label="Buscar conta" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {!items ? <Spinner /> : list.length === 0 ? <p className="empty">Nenhuma conta encontrada.</p> : (
        <table className="table">
          <thead><tr><th>Nome</th><th>E-mail</th><th>Criada em</th><th>Senha</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id}>
                <td data-label="Nome">{u.name}</td>
                <td data-label="E-mail">{u.email}</td>
                <td data-label="Criada em">{day(u.created_at)}</td>
                <td data-label="Senha">{u.requested_at ? <span className="tag tag--warn">pediu em {day(u.requested_at)}</span> : u.link_expires ? <span className="tag">link válido até {day(u.link_expires)}</span> : '—'}</td>
                <td><button className="btn btn--small" onClick={() => generate(u)}>Gerar link de senha</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
