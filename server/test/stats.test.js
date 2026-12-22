// Estatísticas, comparação entre anos, arquivos públicos e problemas conhecidos.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'historias-stats-'));
process.env.DB_PATH = path.join(tmp, 'test.db');

const { openDb, closeDb } = await import('../db.js');
const { initializeDatabase } = await import('../lib/init.js');
const { buildProfile, getCache, invalidate } = await import('../lib/profile.js');
const { compareYears, movement, publicCsv, stats } = await import('../lib/stats.js');

before(() => initializeDatabase(openDb(), { info() {} }));
after(() => { closeDb(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('distingue ficar, trocar de número e mudar de rua', () => {
  const at = (street, number, issue) => [{ issue, places: [{ street, number, suffix: '' }] }];
  assert.equal(movement(at('a', 1), at('a', 1)), 'ficou');
  assert.equal(movement(at('a', 1), at('a', null)), 'ficou');
  assert.equal(movement(at('a', 1), at('a', 9)), 'numero');
  assert.equal(movement(at('a', 1), at('b', 1)), 'mudou');
  assert.equal(movement(at('a', 1), at('b', 1, {})), null);
});

test('totais batem com o resumo geral e o filtro de ofício restringe', () => {
  const all = stats({ from: 1844, to: 1889 });
  const undated = openDb().prepare('SELECT COUNT(*) n FROM records WHERE year IS NULL').get().n;
  assert.ok(all.totals.entries <= getCache(openDb()).meta.totals.records);
  assert.ok(all.totals.entries >= getCache(openDb()).meta.totals.records - undated);
  assert.equal(all.permanence.reduce((s, p) => s + p.n, 0), all.totals.people);
  const partos = stats({ trade: 'partos', from: 1850, to: 1860 });
  assert.deepEqual(partos.trades.map((t) => t.key), ['partos']);
  assert.ok(partos.totals.entries < all.totals.entries);
});

test('ano com lista incompleta não vira queda nem ausência', () => {
  const med = stats({ from: 1844, to: 1889 }).trades.find((t) => t.key === 'medicina').series;
  assert.equal(med.find((s) => s.year === 1846).n, null);
  assert.ok(med.find((s) => s.year === 1847).n > 100);
  const db = openDb();
  const id = db.prepare(`SELECT a.entity_id id FROM records a JOIN records b ON b.entity_id = a.entity_id AND b.year = 1847
    WHERE a.category = 'Médicos e Cirurgiões' AND b.category = a.category AND a.year = 1845
    AND NOT EXISTS (SELECT 1 FROM records c WHERE c.entity_id = a.entity_id AND c.year = 1846) LIMIT 1`).get().id;
  assert.ok(!buildProfile(db, id).events.some((e) => e.type === 'ausencia' && e.year === 1846));
});

test('comparação só diz que alguém saiu quando a lista existe nos dois anos', () => {
  const c = compareYears({ a: 1870, b: 1885 });
  assert.ok(c.onlyA.includes('Médicos e cirurgiões'));
  assert.ok(c.items.filter((i) => i.cats.includes('Médicos e Cirurgiões') && i.cats.length === 1).every((i) => i.status !== 'saiu'));
  assert.equal(Object.values(c.counts).reduce((a, b) => a + b, 0), c.items.length);
  assert.ok(!compareYears({ a: 1874, b: 1875, trade: 'botica' }).counts.saiu);
});

test('endereços trocados de 1873 não geram mudança e a correção tira a marca', () => {
  const db = openDb();
  const row = db.prepare(`SELECT r.id, r.entity_id FROM records r WHERE r.category = 'Barbeiros' AND r.year = 1873
    AND EXISTS (SELECT 1 FROM records x WHERE x.entity_id = r.entity_id AND x.year = 1872 AND x.category = 'Barbeiros')
    AND NOT EXISTS (SELECT 1 FROM records x WHERE x.entity_id = r.entity_id AND x.year = 1873 AND x.id != r.id) LIMIT 1`).get();
  const p = buildProfile(db, row.entity_id);
  assert.ok(p.addressNote);
  assert.ok(p.periods.every((x) => !x.years.includes(1873)));
  assert.ok(p.records.some((r) => r.year === 1873), 'o registro continua visível');
  db.prepare("UPDATE records SET address = address || ' (conferido)' WHERE id = ?").run(row.id);
  invalidate();
  const q = buildProfile(db, row.entity_id);
  assert.equal(q.addressNote, null);
  assert.ok(q.periods.some((x) => x.years.includes(1873)));
});

test('arquivo público não traz linhas ocultas nem notas internas', () => {
  const db = openDb();
  const total = db.prepare('SELECT COUNT(*) n FROM records').get().n;
  db.prepare("UPDATE records SET hidden = 1, notes = 'NOTA-SECRETA' WHERE id = 10").run();
  db.prepare("UPDATE records SET notes = 'NOTA-SECRETA' WHERE id = 11").run();
  invalidate();
  const csv = publicCsv('registros');
  const lines = csv.slice(1).trimEnd().split('\r\n');
  assert.equal(lines.length - 1, total - 1);
  assert.ok(!csv.includes('NOTA-SECRETA'));
  assert.ok(!/notes|notas/.test(lines[0]));
  assert.ok(lines[0].startsWith('id,verbete_id,lista,oficio,ano'));
  assert.ok(publicCsv('registros', true).slice(1).startsWith('id;verbete_id'));
  const { rows } = getCache(db).meta.totals;
  assert.equal(rows, total - 1);
});
