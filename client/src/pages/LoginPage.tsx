import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import Logo from '../components/Logo';
import { IconHeart, IconPin, IconSearch } from '../components/Icons';

export default function LoginPage() {
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'entrar' | 'cadastro'>(params.get('modo') === 'cadastro' ? 'cadastro' : 'entrar');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const { login, register, user } = useAuth();
  const nav = useNavigate();
  const back = params.get('volta') || '/conta';
  const safeBack = back.startsWith('/') && !back.startsWith('//') ? back : '/conta';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const u = mode === 'entrar' ? await login(email, password) : await register(name, email, password);
      nav(safeBack === '/conta' && u.role === 'admin' && mode === 'entrar' && params.get('volta') === null ? '/admin' : safeBack, { replace: true });
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (user) {
    return (
      <div className="page page--narrow">
        <div className="authcard">
          <h1>Você já está conectado</h1>
          <p>Olá, {user.name}.</p>
          <Link className="pill pill--dark" to="/conta">Ir para minha conta</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="authpage">
      <div className="authcard">
        <div className="authcard__brand"><Logo size={36} /></div>
        <h1>{mode === 'entrar' ? 'Entrar' : 'Criar conta'}</h1>
        <p className="muted">{mode === 'entrar' ? 'Acesse seus favoritos e anotações.' : 'Gratuito. Salve pessoas e lugares e anote suas descobertas.'}</p>
        <div className="segbtns segbtns--full" role="tablist">
          <button role="tab" aria-selected={mode === 'entrar'} className={`segbtn ${mode === 'entrar' ? 'is-on' : ''}`} onClick={() => { setMode('entrar'); setErr(''); }}>Entrar</button>
          <button role="tab" aria-selected={mode === 'cadastro'} className={`segbtn ${mode === 'cadastro' ? 'is-on' : ''}`} onClick={() => { setMode('cadastro'); setErr(''); }}>Criar conta</button>
        </div>
        <form className="form" onSubmit={submit}>
          {mode === 'cadastro' && <label>Nome<input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required /></label>}
          <label>{mode === 'entrar' ? 'E-mail ou usuário' : 'E-mail'}<input type={mode === 'cadastro' ? 'email' : 'text'} autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label>Senha<input type="password" autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'} minLength={mode === 'cadastro' ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} required />
            {mode === 'cadastro' && <small className="muted">Pelo menos 8 caracteres.</small>}
          </label>
          {mode === 'entrar' && <Link className="small" to="/recuperar-senha">Esqueci minha senha</Link>}
          {err && <p className="error" role="alert">{err}</p>}
          <button className="pill pill--dark pill--block pill--lg" disabled={busy}>{busy ? 'Aguarde…' : mode === 'entrar' ? 'Entrar' : 'Criar conta'}</button>
        </form>
        {mode === 'cadastro' && <p className="legal">Usamos seu e-mail só para identificar a conta. Veja a <Link to="/privacidade">Política de privacidade</Link>.</p>}
        <ul className="authcard__perks">
          <li><IconHeart width={16} /> Favorite pessoas, firmas e ruas</li>
          <li><IconPin width={16} /> Filtre o mapa pelos seus favoritos</li>
          <li><IconSearch width={16} /> Guarde anotações da sua pesquisa</li>
        </ul>
      </div>
    </div>
  );
}
