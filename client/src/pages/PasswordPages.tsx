import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../lib/api';

/** Pedido de recuperação: a equipe envia um link ao e-mail da conta. */
export function ForgotPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await api('/auth/forgot', { method: 'POST', json: { email } });
      setSent(true);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="authpage">
      <div className="authcard">
        <h1>Recuperar senha</h1>
        {sent ? (
          <div role="status">
            <p>Pedido registrado. Se houver uma conta com este e-mail, a equipe do projeto vai enviar para ele um link para criar uma nova senha.</p>
            <p className="muted">O envio é feito por uma pessoa, então pode levar alguns dias.</p>
            <Link className="pill pill--dark" to="/entrar">Voltar para entrar</Link>
          </div>
        ) : (
          <form className="form" onSubmit={submit}>
            <p className="muted">Informe o e-mail da sua conta. A equipe do projeto enviará a ele um link para criar uma nova senha.</p>
            <label>E-mail<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
            {err && <p className="error" role="alert">{err}</p>}
            <button className="pill pill--dark pill--block pill--lg" disabled={busy}>{busy ? 'Aguarde…' : 'Pedir link'}</button>
            <Link className="small" to="/entrar">Voltar para entrar</Link>
          </form>
        )}
      </div>
    </div>
  );
}

/** Nova senha a partir do link. O código fica depois do "#" e não chega aos registros do servidor. */
export function ResetPage() {
  const token = useLocation().hash.slice(1);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== again) return setErr('As duas senhas não são iguais.');
    setErr('');
    setBusy(true);
    try {
      await api('/auth/reset', { method: 'POST', json: { token, password } });
      setDone(true);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="authpage">
      <div className="authcard">
        <h1>Criar nova senha</h1>
        {done ? (
          <div role="status">
            <p>Senha alterada. Agora é só entrar com ela.</p>
            <Link className="pill pill--dark" to="/entrar">Entrar</Link>
          </div>
        ) : !token ? (
          <p>Este endereço está incompleto. Abra o link que você recebeu por inteiro ou <Link to="/recuperar-senha">peça um novo</Link>.</p>
        ) : (
          <form className="form" onSubmit={submit}>
            <label>Nova senha<input type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required /><small className="muted">Pelo menos 8 caracteres.</small></label>
            <label>Repita a nova senha<input type="password" autoComplete="new-password" minLength={8} value={again} onChange={(e) => setAgain(e.target.value)} required /></label>
            {err && <p className="error" role="alert">{err}</p>}
            <button className="pill pill--dark pill--block pill--lg" disabled={busy}>{busy ? 'Aguarde…' : 'Salvar senha'}</button>
          </form>
        )}
      </div>
    </div>
  );
}
