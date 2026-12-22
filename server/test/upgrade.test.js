// Atualização de um banco já em uso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'historias-up-'));
process.env.DB_PATH = path.join(tmp, 'test.db');
const { closeDb, openDb, setMeta } = await import('../db.js');
const { initializeDatabase, upgradeDatabase } = await import('../lib/init.js');

test('banco antigo recebe os traçados novos sem perder os corrigidos pela equipe', async () => {
  const db = openDb();
  initializeDatabase(db, { info() {} });
  const gaz = JSON.parse(fs.readFileSync(new URL('../../data/gazetteer.json', import.meta.url), 'utf8'));
  const byId = (id) => gaz.find((s) => s.id === id);
  const geom = (id) => db.prepare('SELECT geom FROM streets WHERE id = ?').get(id).geom;
  const set = db.prepare('UPDATE streets SET geom = ? WHERE id = ?');
  set.run(JSON.stringify(byId('rua-do-sabao').geom_anterior), 'rua-do-sabao');
  set.run('[[-22.9,-43.1],[-22.91,-43.11]]', 'rua-da-ajuda');
  setMeta('data_version', 2);
  upgradeDatabase(db, { info() {} });
  assert.equal(geom('rua-do-sabao'), JSON.stringify(byId('rua-do-sabao').geom));
  assert.equal(geom('rua-da-ajuda'), '[[-22.9,-43.1],[-22.91,-43.11]]');
  closeDb();
  fs.rmSync(tmp, { recursive: true, force: true });
});
