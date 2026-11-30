import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAddress, streetKey } from '../lib/address.js';
import { nameKey, compatibleNames, significantTokens, similarity } from '../lib/text.js';
import { firmParts, isFirmName, detectKind } from '../lib/analysis.js';

test('grafias antigas da mesma rua geram a mesma chave', () => {
  assert.equal(streetKey('Rua do Cattete'), streetKey('Rua do Catete'));
  assert.equal(streetKey("Rua d'Alfandega"), streetKey('Rua da Alfândega'));
  assert.equal(streetKey('Rua das Larangeiras'), streetKey('Rua das Laranjeiras'));
  assert.equal(streetKey("Campo d'Acclamação"), streetKey('Campo de Aclamação'));
  assert.equal(streetKey('Rua de S. Pedro'), streetKey('Rua de São Pedro'));
  assert.notEqual(streetKey('Praça de D. Pedro II'), streetKey('Praça de D. Pedro I'));
});

test('endereços com vários lugares são separados com papel e número', () => {
  const p = parseAddress('Consultorio Rua da Candelaria, n.º 32; reside no Andarahy, n.º 5');
  assert.equal(p.length, 2);
  assert.equal(p[0].number, 32);
  assert.equal(p[0].role, 'consultório');
  assert.equal(p[1].role, 'residência');
  assert.equal(p[1].street, 'Andarahy');
  const q = parseAddress('Rua dos Ourives, n.º 34 C');
  assert.equal(q[0].number, 34);
  assert.equal(q[0].suffix, 'C');
  assert.equal(parseAddress('Rua de Theophilo Ottoni, n.º 85 e 87')[0].suffix, '');
  assert.equal(parseAddress('Rua da Praia do Peixe').length, 1, 'tipo dentro do nome não abre novo endereço');
  assert.deepEqual(parseAddress('******'), []);
});

test('nomes: tratamento, "e C." e "& C." são equivalentes', () => {
  assert.equal(nameKey('Dr. José Custodio Paes'), nameKey('José Custodio Paes'));
  assert.equal(nameKey('Berrini e C.'), nameKey('Berrini & C.'));
  assert.equal(nameKey('Antonio Ferreira Alves e C.ª'), nameKey('Antonio Ferreira Alves & C.'));
  assert.ok(similarity(nameKey('Charles Deillon'), nameKey('Charles Teillon')) > 0.85);
});

test('nomes abreviados compatíveis', () => {
  assert.ok(compatibleNames(significantTokens('J. J. de Oliveira'), significantTokens('João José de Oliveira')));
  assert.ok(compatibleNames(significantTokens('Dr. Sigaud'), significantTokens('Dr. José Francisco Xavier Sigaud')));
  assert.ok(!compatibleNames(significantTokens('Francisco Pinheiro Bastos'), significantTokens('Graciano Pinheiro Bastos')));
});

test('firmas e seus sócios', () => {
  assert.ok(isFirmName('Vieira Braga Filho & Faria'));
  assert.ok(isFirmName('Rocha e Vieira Braga'));
  assert.ok(!isFirmName('Laurindo José da Silva e Senna'));
  assert.deepEqual(firmParts('Vieira Braga Filho & Faria').parts.map((p) => p.text), ['Vieira Braga Filho', 'Faria']);
  assert.deepEqual(firmParts('Joaquim dos Santos Coelho & C.').parts.map((p) => p.text), ['Joaquim dos Santos Coelho']);
  assert.deepEqual(firmParts('Custodio de Souza Pinto & Filhos').parts.map((p) => p.text), ['Custodio de Souza Pinto']);
  assert.equal(firmParts('Viuva Peixoto & Diniz').parts[0].widow, true);
  assert.equal(detectKind('Casa de Saude de S. Sebastião', 'Consultorios'), 'instituicao');
  assert.equal(detectKind('Balsamo Homogeneo de Garbazza', 'Depósito de Drogas'), 'produto');
});
