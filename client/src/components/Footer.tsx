import { Link } from 'react-router-dom';
import Logo from './Logo';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer__inner">
        <div className="footer__brand"><Logo size={26} /> <strong>Histórias Atlânticas</strong></div>
        <p>Profissionais e estabelecimentos de saúde do Rio de Janeiro no século XIX, a partir do Almanak Laemmert (1844–1889).</p>
        <nav className="footer__links" aria-label="Rodapé">
          <Link to="/mapa">Mapa</Link><Link to="/pessoas">Pessoas e lugares</Link><Link to="/estatisticas">Estatísticas</Link><Link to="/comparar">Comparar anos</Link><Link to="/dados">Dados e citação</Link><Link to="/sobre">Sobre</Link><Link to="/conta">Minha conta</Link><Link to="/privacidade">Privacidade</Link>
        </nav>
      </div>
    </footer>
  );
}
