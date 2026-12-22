// Criação do banco a partir dos arquivos de dados versionados.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, getMeta, now, setMeta } from '../db.js';
import { createBackup } from './backup.js';
import { streetKey } from './address.js';
import { rebuildLocations } from './geocode.js';
import { buildEntities, analyze } from './analysis.js';

/** Aumente quando a leitura dos endereços, o dicionário ou a análise mudarem. */
const DATA_VERSION = 3;

/** Leva um banco já em uso às regras atuais, sem tocar nas correções da equipe. */
export function upgradeDatabase(db, log = console) {
  if (getMeta('data_version', 1) >= DATA_VERSION) return;
  log.info(`Atualizando a leitura dos dados (cópia de segurança: ${createBackup('seguranca')})...`);
  const gaz = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'gazetteer.json'), 'utf8'));
  const has = db.prepare('SELECT 1 FROM streets WHERE id = ?');
  importStreets(db, gaz.filter((s) => !has.get(s.id)));
  // traçados revistos: só troca os que ainda estão como vieram; os corrigidos pela equipe ficam
  const cur = db.prepare('SELECT geom, certainty, current_name FROM streets WHERE id = ?');
  const upd = db.prepare('UPDATE streets SET geom = ?, certainty = ?, current_name = ?, updated_at = ? WHERE id = ?');
  for (const s of gaz) {
    if (!s.geom_anterior) continue;
    const c = cur.get(s.id);
    if (c && c.geom === JSON.stringify(s.geom_anterior)) upd.run(JSON.stringify(s.geom), s.certeza, s.id === 'largo-da-se' ? s.atual : c.current_name, now(), s.id);
  }
  rebuildLocations(db);
  const res = analyze(db);
  setMeta('data_version', DATA_VERSION);
  log.info(`Dados atualizados: ${res.suggestions} sugestões em análise.`);
}

function importStreets(db, list) {
  const insS = db.prepare('INSERT INTO streets(id, name, current_name, certainty, geom, notes, updated_at) VALUES(?,?,?,?,?,?,?)');
  const insA = db.prepare("INSERT OR IGNORE INTO street_aliases(key, street_id, label, source) VALUES(?,?,?, 'gazetteer')");
  for (const s of list) {
    insS.run(s.id, s.nome, s.atual || '', s.certeza || 'baixa', JSON.stringify(s.geom || []), s.nota || '', now());
    // "Rua do Príncipe (Catete)" é homônima: o nome sozinho pertence à primeira da lista
    for (const label of [s.nome, ...(s.aliases || [])]) {
      const k = streetKey(label.replace(/\s*\(.*\)$/, ''));
      if (k) insA.run(k, s.id, label);
    }
  }
}

export function initializeDatabase(db, log = console) {
  const t0 = Date.now();
  const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'almanak.json'), 'utf8'));
  const gaz = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'gazetteer.json'), 'utf8'));
  db.exec('BEGIN');
  try {
    const insR = db.prepare(`INSERT INTO records(source_id, category, year, name, address, ad, reference, notes, orig_name, orig_address, orig_year, updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const r of raw) {
      insR.run(r.id, r.categoria, r.ano, r.nome, r.endereco, r.anuncio, r.referencia, r.observacoes || '', r.nome, r.endereco, r.ano, now());
    }
    importStreets(db, gaz);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  log.info(`${raw.length} registros e ${gaz.length} logradouros importados.`);
  rebuildLocations(db);
  const n = buildEntities(db);
  log.info(`${n} entidades (pessoas, firmas, instituições) criadas.`);
  rebuildLocations(db); // recalcula posições usando o id da entidade
  const res = analyze(db);
  setMeta('initialized_at', now());
  setMeta('data_version', DATA_VERSION);
  log.info(`Análise: ${res.suggestions} sugestões para revisão. Total ${Date.now() - t0} ms.`);
}
