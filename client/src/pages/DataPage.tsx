import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import Cite, { CopyText } from '../components/Cite';

const FILES = [
  { key: 'registros', title: 'Registros', text: 'Uma linha por registro da planilha, com nome, endereço, página do Almanak, perfil e posição estimada no mapa.' },
  { key: 'perfis', title: 'Perfis', text: 'Pessoas, firmas e instituições, com o período em que aparecem, as listas e os ofícios.' },
  { key: 'vinculos', title: 'Vínculos', text: 'Sociedades, sucessões e outros vínculos entre perfis, com a evidência de cada um.' },
  { key: 'logradouros', title: 'Logradouros', text: 'Ruas, praças e bairros, com o nome atual e o ponto central aproximado.' },
];

const COLUMNS: [string, string][] = [
  ['verbete_id', 'Identifica a entrada do Almanak. Linhas com o mesmo número são a mesma entrada transcrita em mais de uma lista: conte os números diferentes, não as linhas.'],
  ['lista, oficio', 'A lista do Almanak e o ofício a que ela pertence. As listas de comércio de drogas formam um ofício só.'],
  ['nome, endereco, ano', 'Os valores atuais, com as correções da equipe.'],
  ['nome_transcrito, endereco_transcrito, ano_transcrito', 'Os valores como estavam na planilha original.'],
  ['perfil_id, perfil', 'O perfil em que o registro foi reunido. A junção por nome é automática e pode ter erros.'],
  ['latitude, longitude, precisao', 'Posição estimada, não medida. Em “aproximada”, a incerteza é maior.'],
];

export default function DataPage() {
  useEffect(() => { document.title = 'Dados e citação · Histórias Atlânticas'; return () => { document.title = 'Histórias Atlânticas'; }; }, []);
  return (
    <div className="page page--narrow">
      <span className="eyebrow">• Dados e citação</span>
      <h1>Baixar e citar os dados</h1>
      <p className="lead">Os arquivos têm o mesmo conteúdo público do site e saem sempre com as correções mais recentes.</p>

      <h2 className="mt">Arquivos</h2>
      <ul className="files">
        {FILES.map((f) => (
          <li key={f.key} className="card">
            <h3>{f.title}</h3>
            <p>{f.text}</p>
            <div className="btn-row">
              <a className="pill pill--dark pill--sm" href={`/api/download/${f.key}.csv?formato=excel`} download aria-label={`${f.title}: baixar para Excel`}>Para Excel</a>
              <a className="pill pill--ghost pill--sm" href={`/api/download/${f.key}.csv`} download aria-label={`${f.title}: baixar CSV padrão`}>CSV padrão</a>
            </div>
          </li>
        ))}
      </ul>
      <p className="hint">“Para Excel” separa as colunas com ponto e vírgula e usa vírgula decimal, como o Excel em português espera. Para R, Python ou QGIS, use o CSV padrão.</p>

      <section className="card mt" aria-labelledby="h-cols">
        <h2 id="h-cols">O que há em “Registros”</h2>
        <dl className="cols">{COLUMNS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </section>

      <section className="card" aria-labelledby="h-lim">
        <h2 id="h-lim">Limites conhecidos</h2>
        <ul className="plain">
          <li>A transcrição vai de 1844 a 1875 na maioria das listas. Depois disso, só algumas continuam.</li>
          <li>Barbeiros de 1873: na planilha, os endereços estão fora de ordem e não correspondem aos nomes.</li>
          <li>Médicos e cirurgiões de 1846: só os nomes com A. Boticários de 1875: só de A a J.</li>
          <li>Instrumentos cirúrgicos entre 1852 e 1862: em vários anos há só um a cinco nomes. A lista pode estar incompleta e precisa ser conferida.</li>
          <li>Em 1875 muitas casas mudam de número na mesma rua, sinal de renumeração.</li>
          <li>As posições no mapa são estimadas pelo nome da rua e pelo número. <Link to="/sobre#localizacao">Como isso é feito</Link>.</li>
        </ul>
      </section>

      <Cite />

      <section className="card" aria-labelledby="h-src">
        <h2 id="h-src">A fonte original</h2>
        <CopyText label="Almanak Laemmert" text="ALMANAK administrativo, mercantil e industrial da Corte e Província do Rio de Janeiro. Rio de Janeiro: Eduardo & Henrique Laemmert, 1844-1889. Anual." />
        <p className="hint">Troque o período pelo ano consultado e acrescente a página, que está na coluna “referencia”.</p>
      </section>

      <section className="card" aria-labelledby="h-lic">
        <h2 id="h-lic">Condições de uso</h2>
        <p>
          Os dados transcritos e organizados pelo projeto estão sob a licença <a rel="license" href="https://creativecommons.org/licenses/by/4.0/deed.pt-br">Creative Commons Atribuição 4.0 (CC BY 4.0)</a>.
          Você pode copiar, adaptar e republicar, inclusive para fins comerciais, desde que cite o projeto, indique a licença e diga se fez alterações.
        </p>
        <CopyText label="Crédito para reuso" text={`Histórias Atlânticas: a saúde no Rio de Janeiro do século XIX (${location.origin}), CC BY 4.0, https://creativecommons.org/licenses/by/4.0/`} />
        <p>
          As colunas de latitude e longitude são exceção: vêm em boa parte de traçados do <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> e seguem a
          licença <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>. Ao usá-las, credite também “© colaboradores do OpenStreetMap”.
        </p>
      </section>
    </div>
  );
}
