import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMeta } from '../lib/api';
import type { Meta } from '../lib/types';

export default function AboutPage() {
  const [meta, setMeta] = useState<Meta | null>(null);
  useEffect(() => { getMeta().then(setMeta).catch(() => undefined); }, []);
  const t = meta?.totals;
  const pct = t ? Math.round((t.located / t.records) * 100) : null;

  return (
    <div className="page page--narrow prose">
      <span className="eyebrow">• Sobre</span>
      <h1>Histórias Atlânticas</h1>
      <p className="lead">
        Um mapa da saúde no Rio de Janeiro do século XIX: quem eram os médicos, boticários, barbeiros-sangradores, parteiras,
        dentistas e comerciantes de drogas, onde atendiam e como se moviam pela cidade ano a ano.
      </p>

      {t && (
        <dl className="stats stats--inline">
          <div><dt>Registros transcritos</dt><dd>{t.records.toLocaleString('pt-BR')}</dd></div>
          <div><dt>Pessoas, firmas e instituições</dt><dd>{t.entities.toLocaleString('pt-BR')}</dd></div>
          <div><dt>Registros localizados no mapa</dt><dd>{pct}%</dd></div>
          <div><dt>Anos</dt><dd>{meta!.years[0]}–{meta!.years[meta!.years.length - 1]}</dd></div>
        </dl>
      )}

      <h2>A fonte</h2>
      <p>
        Os dados vêm do <em>Almanak Administrativo, Mercantil e Industrial da Corte e Província do Rio de Janeiro</em>, o
        Almanak Laemmert, publicado anualmente a partir de 1844. Cada registro corresponde a uma entrada do
        Almanak em um ano, com nome, endereço, anúncio (quando houver) e a referência de página. As grafias originais foram
        mantidas — “Cattete”, “Rua d’Alfandega”, “pharmacia” — e podem ser consultadas em cada perfil.
      </p>
      {t && t.rows > t.records && (
        <p>
          A planilha tem {t.rows.toLocaleString('pt-BR')} linhas, porque algumas entradas foram transcritas em mais de uma lista
          (o mesmo comerciante em “Lojas de drogas” e em “Armazéns”, por exemplo). Nos totais, cada entrada conta uma vez.
        </p>
      )}
      <p>
        A transcrição é mais completa entre 1844 e 1875; a partir de 1876 apenas algumas categorias foram transcritas, por isso
        o número de registros cai bastante na linha do tempo. Isso reflete a planilha, não necessariamente a cidade.
      </p>
      <p>
        Você pode <Link to="/dados">baixar os dados e ver como citar</Link>. Os problemas conhecidos da transcrição estão na mesma página.
      </p>

      <h2 id="localizacao">Como os endereços foram localizados</h2>
      <p>
        A posição de cada endereço é uma <strong>estimativa</strong>, feita assim:
      </p>
      <ol>
        <li>O endereço é separado em partes (há registros com consultório e residência, por exemplo) e o nome da rua é normalizado, juntando variações como “Rua do Cattete” e “Rua do Catete”.</li>
        <li>O nome é procurado em um dicionário de logradouros da época, que também reúne nomes antigos e novos da mesma rua (Rua Direita → Primeiro de Março, Rua do Cano → Sete de Setembro, Rua das Violas → Teófilo Otoni…). Assim, uma mudança de nome da rua não aparece como mudança de endereço.</li>
        <li>Quase todas as ruas que ainda existem seguem o traçado atual (OpenStreetMap, via Overture Maps). As que desapareceram foram traçadas sobre a planta de 1867. Algumas, sem confirmação, seguem com posição aproximada.</li>
        <li>O ponto é estimado ao longo desse traçado, proporcional ao número da casa (pares e ímpares em lados opostos). Praças, largos e bairros recebem um ponto central.</li>
      </ol>
      <p>
        Portanto, a posição exata de cada pin é uma estimativa: serve para ver padrões, vizinhanças e deslocamentos, não para
        identificar a fachada exata. Ruas que desapareceram (como a Rua de São Pedro e a Rua do Sabão, demolidas para a abertura
        da Av. Presidente Vargas) aparecem onde a planta de 1867 as mostra. A equipe pode corrigir traçados e associar
        novas grafias na área administrativa.
      </p>

      <h2>O mapa de 1867</h2>
      <p>
        A “Nova planta da cidade do Rio de Janeiro” foi publicada em 1867 por E. &amp; H. Laemmert, os mesmos editores do Almanak. O
        original está na <a href="https://www.loc.gov/item/2003682769/">Library of Congress</a>, livre para uso. Ela foi encaixada no
        mapa atual com 28 pontos que ainda existem, como igrejas e cruzamentos: metade deles fica a até 24 metros do lugar certo, e nas
        bordas a diferença pode passar de 80 metros. <Link to="/mapa?antigo=1867&ano=1867">Ver o mapa de 1867</Link>.
      </p>

      <h2>Pessoas, firmas e parcerias</h2>
      <p>
        Registros com o mesmo nome (desconsiderando diferenças de grafia, acentos e pronomes de tratamento) são reunidos em um
        único perfil. Possíveis duplicatas — erros de digitação, nomes abreviados — são enviadas para revisão da equipe antes de
        serem unidas.
      </p>
      <p>
        Vínculos entre pessoas e firmas são sugeridos automaticamente quando, por exemplo, o nome de uma pessoa aparece na razão
        social de uma firma (“Joaquim dos Santos Coelho &amp; C.”), quando firmas compartilham sócios e endereço, ou quando um
        anúncio menciona “successores de…”. O início e o fim de uma sociedade são estimados pelos anos em que a firma aparece no
        Almanak. Vínculos marcados como <span className="tag tag--maybe">possível</span> ainda não foram confirmados.
      </p>

      <h2>Mudanças de profissão</h2>
      <p>
        Comparamos em quais listas do Almanak a pessoa aparece de um ano para o outro. Só conta como mudança a troca de
        <strong> ofício</strong>: de barbeiro para dentista, por exemplo. Passar de “Lojas de drogas” para “Armazéns” não conta,
        porque o Almanak reclassificava o mesmo negócio. Também não contam ausências de até dois anos seguidas de retorno, nem
        anos em que a lista não foi transcrita.
      </p>

      <h2>Contas e favoritos</h2>
      <p>
        Qualquer pessoa pode criar uma conta gratuita para salvar pessoas, firmas e ruas como favoritas, escrever anotações e
        filtrar o mapa pelos seus favoritos.
      </p>

      <h2>Encontrou um erro?</h2>
      <p>
        Em cada perfil há o botão “Sugerir correção”. As sugestões vão para a fila de revisão da equipe. Toda alteração feita
        pelos administradores fica registrada em um histórico, e a transcrição original é sempre preservada.
      </p>

      <p className="btn-row"><Link className="pill pill--dark" to="/mapa">Explorar o mapa</Link> <Link className="pill pill--ghost" to="/pessoas">Ver o diretório</Link></p>
    </div>
  );
}
