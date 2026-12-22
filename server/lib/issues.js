// Problemas conhecidos da transcrição que atrapalham a leitura dos endereços.
//
// Barbeiros de 1873: na planilha, a coluna de endereços está em ordem alfabética
// própria, separada da coluna de nomes (provavelmente uma ordenação feita só em uma
// coluna). O endereço de cada linha não é o do barbeiro ao lado. O texto continua
// visível, mas não serve para dizer quem mudou de lugar. Corrigir a linha na
// administração tira a marca dela.
export const ADDRESS_ISSUES = [
  { category: 'Barbeiros', year: 1873, text: 'Na planilha, os endereços dos barbeiros de 1873 estão fora de ordem e não correspondem aos nomes. Até a lista ser conferida, eles não contam como mudança de endereço.' },
];

/** A linha tem endereço sabidamente trocado e ainda não corrigido? */
export const issueOf = (r) => ADDRESS_ISSUES.find((i) => i.category === r.category && i.year === r.year && r.address === r.orig_address) || null;

// Entre 1874 e 1875, 6 em cada 10 pessoas mantêm a rua mas trocam de número: sinal
// de renumeração das casas, não de mudança.
export const RENUMBER_YEAR = 1875;

// Listas transcritas só em parte. A ausência de um nome nelas não quer dizer nada,
// então o ano é tratado como não transcrito ao calcular ausências, saídas e totais.
// `rows` é o tamanho atual da lista: se ela for completada, a marca deixa de valer.
export const PARTIAL_LISTS = [
  { category: 'Médicos e Cirurgiões', year: 1846, rows: 12, text: 'Médicos e cirurgiões de 1846: só os nomes com A foram transcritos.' },
  { category: 'Boticário', year: 1875, rows: 65, text: 'Boticários de 1875: só os nomes de A a J foram transcritos.' },
];

/** Tira da cobertura (lista → ano → linhas) os anos incompletos. */
export function withoutPartial(cov) {
  const out = new Map([...cov].map(([c, m]) => [c, new Map(m)]));
  for (const p of PARTIAL_LISTS) if ((cov.get(p.category)?.get(p.year) ?? 0) <= p.rows) out.get(p.category)?.delete(p.year);
  return out;
}
