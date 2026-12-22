// Testa a importação completa em um banco temporário.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'historias-'));
process.env.DB_PATH = path.join(tmp, 'test.db');

const { openDb, closeDb } = await import('../db.js');
const { initializeDatabase } = await import('../lib/init.js');
const { buildProfile, getCache, invalidate } = await import('../lib/profile.js');
const { search } = await import('../lib/search.js');

test('importa a planilha, localiza endereços e gera perfis', () => {
  const db = openDb();
  initializeDatabase(db, { info() {} });
  const recs = db.prepare('SELECT COUNT(*) n FROM records').get().n;
  assert.ok(recs > 19000);
  const located = db.prepare('SELECT COUNT(DISTINCT record_id) n FROM locations WHERE lat IS NOT NULL').get().n;
  assert.ok(located / recs > 0.9, `apenas ${located} de ${recs} localizados`);

  // renomeação de rua não conta como mudança: Rua Direita e Primeiro de Março são a mesma rua
  const ids = db.prepare("SELECT DISTINCT street_id FROM locations WHERE street_text IN ('Rua Direita', 'Rua Primeiro de Março')").all();
  assert.equal(ids.length, 1);

  const p = buildProfile(db, 'antonio-ferreira-alves');
  assert.ok(p.relationships.some((r) => r.other.name.startsWith('Antonio Ferreira Alves e C')));
  assert.ok(p.periods.length >= 1);

  // mudança de profissão: Antonio Ramos dos Santos passa a constar como dentista em 1850
  const ars = buildProfile(db, 'antonio-ramos-dos-santos');
  assert.ok(ars.professions.changes.some((c) => c.year === 1850 && c.real && c.added.includes('Dentistas')));
  assert.ok(ars.events.some((e) => e.type === 'profissao'));

  // busca tolerante: erro de digitação e nome atual de rua
  assert.ok(search(db, 'antronio jose antunes').entities.some((e) => e.name === 'Antonio José Antunes'));
  assert.equal(search(db, 'teofilo otoni').streets[0].name, 'Rua das Violas');
  assert.equal(search(db, 'ouvidor 1860').year, 1860);

  // o mesmo verbete em várias abas conta uma vez, mesmo depois de corrigir uma das linhas
  const totals = () => { invalidate(); return getCache(db).meta; };
  const m = totals();
  assert.ok(m.totals.records < m.totals.rows - 800 && m.totals.records > m.totals.rows - 1200);
  assert.ok(m.yearCounts[1874] < db.prepare('SELECT COUNT(*) n FROM records WHERE year = 1874').get().n);
  assert.equal(Object.values(m.yearCounts).reduce((a, b) => a + b, 0) + 2, m.totals.records);
  const twin = db.prepare("SELECT MIN(id) id FROM records WHERE category IN ('Armazém', 'Lojas de drogas') AND year = 1874 GROUP BY name, address, reference HAVING COUNT(DISTINCT category) = 2").get();
  db.prepare("UPDATE records SET name = 'Corrigido' WHERE id = ?").run(twin.id);
  assert.equal(totals().totals.records, m.totals.records);

  const cache = getCache(db);
  assert.ok(JSON.parse(cache.pointsPayload).points.length > 15000);
  assert.ok(db.prepare("SELECT COUNT(*) n FROM suggestions WHERE type = 'duplicata'").get().n > 100);
  closeDb();
  fs.rmSync(tmp, { recursive: true, force: true });
});
