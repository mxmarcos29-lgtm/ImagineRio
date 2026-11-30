import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="page page--narrow">
      <h1>Página não encontrada</h1>
      <p>O endereço acessado não existe — talvez tenha mudado, como tantas ruas do Rio.</p>
      <p><Link className="btn btn--primary" to="/">Voltar ao mapa</Link></p>
    </div>
  );
}
