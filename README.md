# Histórias Atlânticas

Mapa interativo dos profissionais e estabelecimentos de saúde do Rio de Janeiro no século XIX
(médicos, boticários, barbeiros, parteiras, dentistas, drogarias, casas de saúde…), a partir das
entradas do **Almanak Laemmert** de 1844 a 1889.

- **Página de apresentação** (`/`) com busca rápida, destaques, números do projeto e chamada para criar conta.
- **Mapa com linha do tempo** (`/mapa`): escolha o ano (ou aperte ▶) e veja quem estava onde. Layout em
  três colunas no computador (filtros · mapa · resultados) e mapa em tela cheia com gaveta no celular.
  Setas mostram quem mudou de endereço; filtros rápidos para quem mudou de endereço ou de atividade.
- **Busca estilo Google Maps** no topo do mapa: sugere pessoas/firmas (por todas as grafias registradas),
  ruas (nomes antigos e atuais), categorias e anos; tolera erros de digitação e grafia antiga
  (“Catete” acha “Cattete”, “Teófilo Otoni” acha a Rua das Violas). Enter filtra o mapa pelo texto.
  A lista de resultados acompanha a área visível do mapa.
- **Modo foco**: com uma pessoa selecionada, “Mostrar só esta pessoa” esconde os demais pontos e
  enquadra a trajetória inteira.
- **Agrupamentos**: clicar num círculo numerado destaca o grupo em laranja e lista no painel quem está
  ali; registros no mesmo endereço também se abrem em leque no mapa.
- **Mudanças de profissão**: o histórico mostra quando alguém troca de ofício (ex.: barbeiro → dentista),
  com faixas de atividades por ano. Trocar só de lista dentro do mesmo ofício (loja → armazém de drogas), ausências
  de até dois anos e anos sem transcrição não contam. O ofício de cada lista está em `server/lib/categories.js`.
- **Contas de usuário e favoritos**: qualquer pessoa cria conta (e-mail e senha), favorita pessoas, firmas
  e ruas, escreve anotações e filtra o mapa pelos favoritos (`/conta`).
- **Páginas de lugares** (`/local/:id`): quem esteve em cada rua, quando e em que número.
- **Perfis**: cada pessoa, firma ou instituição tem um perfil com a trajetória pela cidade (mapa e lista
  de endereços), uma linha do tempo de eventos, as grafias do nome, os anúncios e todas as fontes.
- **Vínculos e parcerias**: sociedades (“Fulano & C.”), sucessões (viúvas, “successores de…”),
  firmas reorganizadas e médicos responsáveis por consultórios, com início e fim estimados.
- **Administração**: fila de revisão com possíveis duplicatas, erros de digitação, grafias de ruas,
  anos divergentes, vínculos e relatos de visitantes, além de edição de registros, mesclagem e
  separação de perfis, cadastro de ruas no mapa, histórico de alterações e exportação em CSV.
- **Responsivo**: no celular o painel vira uma gaveta inferior; no tablet e no computador fica na lateral.

## Como rodar

Requisitos: **Node.js 22.13 ou mais recente** (usa o SQLite embutido no Node, sem instalar banco).

```bash
npm install
npm run build
npm start
```

Abra <http://localhost:3000>. Na primeira execução o banco (`data/historias-atlanticas.db`) é criado
automaticamente a partir de `data/almanak.json` e `data/gazetteer.json` (leva poucos segundos).

**No Windows**, o jeito mais fácil é dar dois cliques em **`testar.bat`**, na pasta do projeto. Ele confere o
Node.js, baixa as atualizações (`git pull`), instala as dependências, gera o site, abre o servidor numa janela
própria e o navegador já em <http://localhost:3000>. O menu também roda os testes, recria o banco e cria
administradores.

Para desenvolver com recarregamento automático: `npm run dev` (site em <http://localhost:5173>).

### Privacidade (LGPD)

A página `/privacidade` descreve o que o site guarda. **Antes de abrir ao público**, preencha o responsável e o
contato em `PRIVACY`, no arquivo `client/src/config.ts`, e peça a revisão do encarregado de dados da instituição.
Se mudar o que o site coleta ou os serviços externos que usa, atualize também `client/src/pages/PrivacyPage.tsx`.

### Senha esquecida

O site não envia e-mails sozinho. O pedido feito em `/recuperar-senha` aparece em **Administração → Contas**, onde a
equipe gera um link de uso único (48 horas) e o envia ao e-mail da conta. Contas de administração são recuperadas com
o comando da seção seguinte.

### Acesso administrativo

Visitantes criam conta em `/entrar`. A área administrativa (`/admin`) é exclusiva de contas com papel
de administrador. 
- **Testes no seu computador** (`testar.bat` ou `npm run dev`): usuário `admin`, senha `admin`. Nesse modo
  (`--teste`) o site só aceita acesso do próprio computador.
- **`npm start`**: a senha `admin` nunca vale. Na primeira execução é criada uma senha aleatória, mostrada
  uma única vez na janela do servidor.

Para criar um administrador ou trocar a senha:

```bash
npm run admin:create -- seu_usuario uma-senha-forte
```

Com `NODE_ENV=production` nenhuma senha é mostrada: defina `ADMIN_PASSWORD` (8+ caracteres)
(e opcionalmente `ADMIN_USER`) no primeiro start ou use o comando acima.

### Variáveis de ambiente

| Variável | Para quê |
| --- | --- |
| `PORT` | Porta HTTP (padrão 3000) |
| `DB_PATH` | Caminho do banco SQLite (padrão `data/historias-atlanticas.db`) |
| `ADMIN_USER`, `ADMIN_PASSWORD` | Cria o primeiro administrador |
| `TRUST_PROXY=1` | Obrigatória quando o site fica atrás de um proxy (Render, Railway, nginx). Não use sem proxy |
| `HOST` | Endereço em que o servidor escuta (padrão: todos) |
| `BACKUP_KEEP` | Quantas cópias diárias manter (padrão 14) |
| `COOKIE_SECURE=1` | Força cookie `Secure` (use atrás de HTTPS) |

### Publicar

Qualquer serviço que rode Node serve (Render, Railway, Fly.io, um VPS…). Há um `Dockerfile`:

```bash
docker build -t historias-atlanticas .
docker run -p 3000:3000 -v $(pwd)/dados:/app/data-db -e ADMIN_PASSWORD=troque-isto historias-atlanticas
```

O volume guarda o banco, ou seja, **as correções dos administradores e as contas/favoritos dos usuários**.
Faça backup desse arquivo (`historias-atlanticas.db`) — ou exporte o CSV pelo painel — regularmente.

### Cópias de segurança e desfazer

O servidor guarda uma cópia do banco por dia em `backups/`, ao lado do banco. Pelo painel dá para criar e
baixar cópias. Guarde algumas **fora do servidor**: se o disco se perder, as cópias vão junto. Elas contêm
e-mails e senhas cifradas dos usuários.

```bash
npm run db:backup                 # cria uma cópia
npm run db:restore                # lista as cópias
npm run db:restore -- <nome.db>   # restaura (com o servidor fechado)
```

Em *Administração → Histórico*, cada ação tem **Desfazer**. Ações feitas antes desta função existir não podem
ser desfeitas.

### Revisão pelo teclado

Na tela **Revisão**: `J`/`K` próxima e anterior, `A` aprovar, `R` rejeitar, `1`/`2` manter o nome de A ou B, `X`
selecionar e `Z` desfazer a última decisão (ou o último lote). Os atalhos podem ser desligados na própria tela.

## Organização

```
data/
  almanak.json        planilha convertida (transcrição original, intacta)
  gazetteer.json      dicionário inicial de logradouros históricos com coordenadas aproximadas
scripts/
  import_xls.py       converte a planilha .xls em data/almanak.json
  init-db.js          (re)cria o banco — npm run db:init [-- --force]
  reanalyze.js        recalcula posições e sugestões sem perder correções
  create-admin.js     cria/atualiza administrador
server/
  index.js            servidor HTTP (Express)
  db.js               esquema SQLite
  lib/address.js      separa e normaliza endereços ("Rua d'Alfandega" = "Rua da Alfândega")
  lib/geocode.js      posiciona cada endereço no traçado da rua pelo número
  lib/analysis.js     agrupa perfis, detecta duplicatas, vínculos e gera sugestões
  lib/profile.js      dados do mapa, perfis, linha do tempo e mudanças de profissão
  lib/search.js       busca tolerante (pessoas, ruas, categorias, anos)
  lib/auth.js         contas, sessões e papéis (visitante / administrador)
  routes/             API pública, contas/favoritos e administração
client/src/
  pages/              Apresentação, Mapa, Perfil, Lugar, Diretório, Conta, Entrar, Sobre
  components/         mapa (Leaflet), busca, filtros, resultados, linha do tempo, painéis
  admin/              área administrativa
  config.ts           camadas de mapa (inclusive mapas históricos)
```

## Como os dados são tratados

1. **Transcrição preservada.** Cada registro guarda o texto original (`orig_*`); correções ficam em
   campos separados e no histórico.
2. **Verbetes.** O mesmo trecho do Almanak foi transcrito em várias abas de drogas. Nos totais cada verbete conta uma
   vez (`entryKey` em `server/db.js`); os números por categoria seguem contando cada lista. No CSV, linhas do mesmo
   verbete têm o mesmo `entry_id`.
2. **Endereços.** Um campo pode citar vários lugares (“Consultorio Rua X, 32; reside no Andarahy”):
   cada parte vira uma localização com papel (consultório, residência, depósito…). Os nomes passam
   por uma chave fonética que junta grafias antigas (Cattete/Catete, Theresa/Thereza, d’/da…).
3. **Ruas renomeadas** (Rua Direita → Primeiro de Março, Rua do Cano → Sete de Setembro, Rua das
   Violas → Teófilo Otoni etc.) apontam para o mesmo logradouro, então a troca de nome não aparece como
   mudança de endereço. No mapa, com “Ruas com os nomes da época” ligado, o rótulo muda conforme o ano.
4. **Posição provisória.** A posição é interpolada ao longo de um traçado aproximado da rua conforme o
   número (pares e ímpares em lados opostos). **As coordenadas do `gazetteer.json` foram estimadas a
   partir do traçado atual do Centro e devem ser conferidas** — na aba *Logradouros* é possível
   redesenhar o traçado clicando no mapa e cadastrar as ruas que faltam.
5. **Perfis.** Registros com o mesmo nome normalizado na mesma categoria formam um perfil. Em categorias
   diferentes, só são unidos automaticamente se dividem um endereço ou se o nome é longo e distintivo;
   o resto vai para revisão.
6. **Sugestões.** Duplicatas (grafia parecida, nome abreviado compatível, endereço em comum), vínculos,
   grafias de rua suspeitas e anos que divergem da referência vão para a fila de revisão. Nada é
   mesclado sem aprovação. Rejeições ficam registradas e não voltam numa reanálise.

### Mudou a regra de leitura dos dados?

Aumente `DATA_VERSION` em `server/lib/init.js`: ao abrir, o servidor faz uma cópia do banco, inclui as ruas novas
do dicionário e recalcula posições e sugestões, preservando as correções da equipe.

## Mapas históricos

O site já traz a “Nova planta da cidade do Rio de Janeiro” (Laemmert, 1867; Library of Congress, livre
para uso), em blocos dentro de `client/public/mapas/1867/`. Link direto: `/mapa?antigo=1867`. Encaixe por
28 pontos de controle: erro mediano de 24 m, até cerca de 90 m nas bordas.

Os traçados de `data/gazetteer.json` vêm do OpenStreetMap (via Overture Maps, licença ODbL) para as ruas
que ainda existem e dessa planta para as demolidas. `geom_anterior` guarda o traçado antigo, para que a
atualização troque só o que a equipe não corrigiu.

Para acrescentar outros mapas georreferenciados, use a lista `HISTORICAL_LAYERS` em `client/src/config.ts`:

```ts
export const HISTORICAL_LAYERS: HistoricalLayer[] = [
  // mosaico (gerado por QGIS/MapTiler/gdal2tiles)
  { id: 'planta-1858', label: 'Planta da cidade', year: 1858, tiles: '/mapas/1858/{z}/{x}/{y}.png' },
  // ou uma imagem única com os cantos sul-oeste e norte-leste
  { id: 'planta-1890', label: 'Planta', year: 1890, image: '/mapas/1890.jpg', bounds: [[-22.93, -43.21], [-22.89, -43.16]] },
];
```

Coloque os arquivos em `client/public/mapas/` e rode `npm run build`. A camada aparece no botão de
camadas do mapa, com controle de transparência.

## Atualizar a planilha

Se a planilha original for revisada, converta de novo e recrie o banco (isso **apaga** as correções
feitas na administração — exporte o CSV antes):

```bash
pip install xlrd
python3 scripts/import_xls.py caminho/para/planilha.xls
npm run db:init -- --force
```

## Estatísticas, comparação e dados abertos

- `/estatisticas`: totais, ofícios por ano, ruas, permanência e mudanças. Filtros por ofício e período ficam no endereço da página.
- `/comparar?a=1850&b=1870`: quem ficou, mudou de rua, entrou e saiu entre dois anos.
- `/dados`: arquivos CSV e modelos de citação. Os arquivos saem de `/api/download/registros.csv` (também `perfis`, `vinculos` e `logradouros`; `?formato=excel` para o Excel em português). Linhas ocultas e notas internas nunca entram.

Os dados estão sob a licença CC BY 4.0; latitude, longitude e traçados das ruas seguem a ODbL do OpenStreetMap. Veja [LICENCA-DADOS.md](LICENCA-DADOS.md). O texto do site fica em “Condições de uso”, em `client/src/pages/DataPage.tsx`.

## Problemas conhecidos da transcrição

Ficam em `server/lib/issues.js`:

- **Barbeiros de 1873**: os endereços da planilha estão em ordem alfabética, soltos dos nomes. Não contam como mudança. Corrigir o endereço de uma linha na administração tira a marca dela.
- **Médicos de 1846** (só nomes com A) e **Boticários de 1875** (só A a J): tratados como listas não transcritas ao calcular ausências e saídas. A marca some quando a lista ganha linhas.
- **1875**: muitas casas trocam de número na mesma rua, sinal de renumeração.

## Testes

```bash
npm test
```
