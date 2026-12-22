import { Link } from 'react-router-dom';
import { PRIVACY } from '../config';

export default function PrivacyPage() {
  return (
    <div className="page page--narrow prose">
      <h1>Política de privacidade</h1>
      <p className="lead">Dá para usar o mapa, os perfis e a busca sem criar conta e sem se identificar. Só guardamos dados pessoais de quem cria uma conta ou deixa um contato.</p>
      <p className="muted small">Atualizada em 22 de dezembro de 2026.</p>

      <h2>Quem é responsável</h2>
      <p>
        {PRIVACY.controller ? <>O responsável pelo tratamento dos dados é <strong>{PRIVACY.controller}</strong>. </> : 'O responsável é a equipe do projeto Histórias Atlânticas. '}
        {PRIVACY.contact ? <>Pedidos e dúvidas: <a href={`mailto:${PRIVACY.contact}`}>{PRIVACY.contact}</a>.</> : 'O contato para pedidos sobre dados pessoais ainda será publicado aqui.'}
      </p>

      <h2>O que guardamos e por quê</h2>
      <table>
        <thead><tr><th>Dado</th><th>Para quê</th><th>Até quando</th></tr></thead>
        <tbody>
          <tr><td>Nome e e-mail da conta</td><td>Identificar sua conta e recuperar a senha</td><td>Até você excluir a conta</td></tr>
          <tr><td>Senha</td><td>Entrar na conta. Guardamos só um código derivado dela, que não permite lê-la</td><td>Até você excluir a conta</td></tr>
          <tr><td>Favoritos e anotações</td><td>Mostrá-los para você</td><td>Até você apagá-los ou excluir a conta</td></tr>
          <tr><td>Contato deixado em “Sugerir correção” (opcional)</td><td>Falar com você sobre a correção</td><td>180 dias depois de o relato ser resolvido</td></tr>
          <tr><td>Endereço de internet (IP)</td><td>Limitar tentativas repetidas de login e envio</td><td>Fica só na memória do servidor; não é gravado pelo site</td></tr>
        </tbody>
      </table>
      <p>Os dados da conta são usados para prestar o serviço que você pediu ao criá-la. O contato em relatos é usado com o seu consentimento, dado ao preenchê-lo. O limite de tentativas protege a segurança do site.</p>

      <h2>Quem vê</h2>
      <p>A equipe que administra o site vê seu nome, seu e-mail e os relatos enviados. As telas de administração não mostram favoritos e anotações, mas eles ficam no banco de dados, a que os responsáveis técnicos têm acesso. Não vendemos nem usamos seus dados para publicidade.</p>

      <h2>Cookies e serviços externos</h2>
      <p>Usamos um único cookie, criado quando você entra na conta e válido por até 30 dias, para manter a sessão aberta. O navegador também guarda preferências de uso da administração. Não há cookies de publicidade nem ferramentas de estatística.</p>
      <p>As imagens de fundo do mapa vêm da <a href="https://carto.com/privacy" target="_blank" rel="noreferrer">CARTO</a> e, na camada de satélite, da <a href="https://www.esri.com/en-us/privacy/overview" target="_blank" rel="noreferrer">Esri</a>. Ao abrir o mapa, seu navegador pede essas imagens diretamente a elas, que recebem seu IP e a área consultada. Esses serviços podem estar fora do Brasil.</p>

      <h2>Cópias de segurança</h2>
      <p>O banco de dados é copiado todos os dias, e as 14 cópias mais recentes são mantidas. A equipe também pode fazer cópias avulsas. Por isso, dados de uma conta excluída podem continuar em cópias antigas até que elas sejam substituídas ou apagadas.</p>

      <h2>Seus direitos</h2>
      <p>A Lei Geral de Proteção de Dados (Lei nº 13.709/2018) garante, entre outros, o direito de acessar, corrigir, levar e apagar seus dados. Em <Link to="/conta">Minha conta</Link> você pode:</p>
      <ul>
        <li>baixar uma cópia dos seus dados;</li>
        <li>corrigir seu nome e trocar a senha;</li>
        <li>excluir a conta, com favoritos e anotações.</li>
      </ul>
      <p>Para outros pedidos, como mudar o e-mail ou apagar um relato, fale com a equipe. Você também pode procurar a Autoridade Nacional de Proteção de Dados (ANPD).</p>

      <h2>Pessoas citadas no mapa</h2>
      <p>Os perfis reúnem informações publicadas no Almanak Laemmert entre 1844 e 1889, sobre pessoas que atuaram no Rio de Janeiro do século XIX. Se algo estiver errado, use o botão “Sugerir correção” no perfil.</p>
    </div>
  );
}
