import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { User } from '../lib/types';

function NameForm({ user }: { user: User }) {
  const { updateUser } = useAuth();
  const [name, setName] = useState(user.name);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await api<{ user: User }>('/me', { method: 'PATCH', json: { name } });
      updateUser(r.user);
      setMsg({ ok: true, text: 'Nome atualizado.' });
    } catch (ex) {
      setMsg({ ok: false, text: (ex as Error).message });
    }
  };
  return (
    <form className="form" onSubmit={submit}>
      <label>Nome<input autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} required /></label>
      {msg && <p className={msg.ok ? 'okmsg' : 'error'} role="status">{msg.text}</p>}
      <button className="pill pill--dark">Salvar nome</button>
    </form>
  );
}

function PasswordForm({ user }: { user: User }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== again) return setMsg({ ok: false, text: 'As duas senhas não são iguais.' });
    setBusy(true);
    try {
      await api('/me/password', { method: 'POST', json: { current, password } });
      setCurrent(''); setPassword(''); setAgain('');
      setMsg({ ok: true, text: 'Senha alterada. Os outros aparelhos foram desconectados.' });
    } catch (ex) {
      setMsg({ ok: false, text: (ex as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="form" onSubmit={submit}>
      <input type="text" name="username" autoComplete="username" value={user.username} readOnly hidden />
      <label>Senha atual<input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></label>
      <label>Nova senha<input type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required /><small className="muted">Pelo menos 8 caracteres.</small></label>
      <label>Repita a nova senha<input type="password" autoComplete="new-password" minLength={8} value={again} onChange={(e) => setAgain(e.target.value)} required /></label>
      {msg && <p className={msg.ok ? 'okmsg' : 'error'} role="status">{msg.text}</p>}
      <button className="pill pill--dark" disabled={busy}>Trocar senha</button>
    </form>
  );
}

export default function AccountSettings({ user }: { user: User }) {
  const remove = async () => {
    if (!confirm('Excluir sua conta e todos os favoritos? Esta ação não pode ser desfeita.')) return;
    await api('/me', { method: 'DELETE' });
    window.location.href = '/';
  };
  return (
    <section className="accsettings" aria-labelledby="h-settings">
      <h2 id="h-settings">Configurações da conta</h2>
      <details><summary>Trocar senha</summary><PasswordForm user={user} /></details>
      <details><summary>Mudar nome</summary><NameForm user={user} /></details>
      <details>
        <summary>Meus dados</summary>
        <div>
          <p>Baixe uma cópia do que o site guarda sobre você: conta, favoritos e anotações. Saiba mais na <Link to="/privacidade">Política de privacidade</Link>.</p>
          <div className="btn-row">
            <a className="pill pill--ghost" href="/api/me/export" download>Baixar meus dados</a>
            {user.role !== 'admin' && <button className="pill pill--ghost" onClick={remove}>Excluir minha conta</button>}
          </div>
        </div>
      </details>
    </section>
  );
}
