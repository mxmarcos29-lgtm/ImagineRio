import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import Spinner from '../components/Spinner';
import { IconDownload, IconRefresh } from '../components/Icons';
import { useAdmin } from './AdminApp';

interface Stats {
  records: number;
  entries: number;
  hidden: number;
  edited: number;
  entities: number;
  streets: number;
  relationships: { status: string; n: number }[];
  pending: Record<string, number>;
  resolved: Record<string, number>;
  locations: { n: number; located: number; unmatched: number };
  recent: { id: number; at: string; user: string; action: string; target: string }[];
}

export const TYPE_INFO: Record<string, { label: string; help: string }> = {
  duplicata: { label: 'Possíveis duplicatas', help: 'Nomes muito parecidos ou abreviados que podem ser a mesma pessoa/firma.' },
  vinculo: { label: 'Vínculos e parcerias', help: 'Sociedades, sucessões e reorganizações de firmas detectadas automaticamente.' },
  logradouro: { label: 'Grafias de logradouro', help: 'Nomes de rua com erro de digitação associados por aproximação.' },
  ano: { label: 'Anos divergentes', help: 'Ano do registro diferente do ano citado na referência do Almanak.' },
  repetido: { label: 'Linhas repetidas', help: 'A mesma pessoa, na mesma lista, ano e endereço, em mais de uma linha da planilha. As repetidas são ocultadas, não apagadas.' },
  relato: { label: 'Relatos de visitantes', help: 'Correções enviadas pelo formulário público.' },
};

interface Backup { name: string; size: number; at: string; kind: string }
const BACKUP_KIND: Record<string, string> = { auto: 'diária', manual: 'manual', seguranca: 'antes da reanálise' };

function Backups() {
  const { toast } = useAdmin();
  const [items, setItems] = useState<Backup[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api<{ items: Backup[] }>('/admin/backups').then((r) => setItems(r.items));
  useEffect(() => { load(); }, []);
  return (
    <>
      <h2>Cópias de segurança</h2>
      <p className="muted small">Uma cópia por dia é feita sozinha (ficam as 14 últimas); as manuais ficam guardadas. Baixe uma de vez em quando para outro computador. O arquivo contém os e-mails dos usuários: não compartilhe.</p>
      <button className="btn" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await api('/admin/backups', { method: 'POST' }); toast('Cópia criada.'); await load(); }
        catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
      }}>{busy ? 'Copiando…' : 'Fazer uma cópia agora'}</button>
      <ul className="activity">
        {items?.slice(0, 6).map((b) => (
          <li key={b.name}><time>{new Date(b.at).toLocaleString('pt-BR')}</time> {BACKUP_KIND[b.kind]} · {(b.size / 1e6).toFixed(1)} MB · <a href={`/api/admin/backups/${b.name}`}>baixar</a></li>
        ))}
      </ul>
    </>
  );
}

export default function Dashboard() {
  const [s, setS] = useState<Stats | null>(null);
  const [busy, setBusy] = useState(false);
  const { changed, toast } = useAdmin();
  const load = () => api<Stats>('/admin/stats').then(setS);
  useEffect(() => { load(); }, []);
  if (!s) return <Spinner />;
  const pct = Math.round((s.locations.located / s.locations.n) * 100);
  const totalPending = Object.values(s.pending).reduce((a, b) => a + b, 0);

  return (
    <div className="dash">
      <div className="dash__head">
        <h1>Painel</h1>
        <div className="btn-row">
          <button className="btn" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              const r = await api<{ suggestions: number; ms: number }>('/admin/reanalyze', { method: 'POST' });
              toast(`Reanálise concluída em ${(r.ms / 1000).toFixed(1)} s.`);
              changed();
              load();
            } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
          }}><IconRefresh width={16} /> {busy ? 'Reanalisando…' : 'Reanalisar dados'}</button>
          <a className="btn" href="/api/admin/export.csv"><IconDownload width={16} /> Exportar planilha corrigida (CSV)</a>
        </div>
      </div>

      <dl className="stats">
        <div><dt>Linhas da planilha</dt><dd>{s.records.toLocaleString('pt-BR')}</dd></div>
        <div><dt>Verbetes do Almanak</dt><dd>{s.entries.toLocaleString('pt-BR')}</dd></div>
        <div><dt>Linhas corrigidas</dt><dd>{s.edited}</dd></div>
        <div><dt>Perfis</dt><dd>{s.entities.toLocaleString('pt-BR')}</dd></div>
        <div><dt>Endereços localizados</dt><dd>{pct}%</dd></div>
        <div><dt>Pendências</dt><dd>{totalPending}</dd></div>
      </dl>

      <h2>Fila de revisão</h2>
      <div className="dash__cards">
        {Object.entries(TYPE_INFO).map(([k, v]) => (
          <Link key={k} to={`/admin/revisao?tipo=${k}`} className="card dash__card">
            <span className="dash__n">{s.pending[k] || 0}</span>
            <strong>{v.label}</strong>
            <span className="muted">{v.help}</span>
          </Link>
        ))}
        <Link to="/admin/logradouros" className="card dash__card">
          <span className="dash__n">{s.locations.unmatched}</span>
          <strong>Endereços sem localização</strong>
          <span className="muted">Ruas que ainda não estão no dicionário de logradouros. Cadastre-as para aparecerem no mapa.</span>
        </Link>
      </div>

      <h2>Atividade recente</h2>
      {s.recent.length === 0 ? <p className="muted">Nenhuma alteração ainda.</p> : (
        <ul className="activity">
          {s.recent.map((a) => <li key={a.id}><time>{new Date(a.at).toLocaleString('pt-BR')}</time> <strong>{a.user}</strong> {a.action} <span className="muted">{a.target}</span></li>)}
        </ul>
      )}
      <p><Link to="/admin/historico">Ver histórico completo</Link></p>
      <Backups />
    </div>
  );
}
