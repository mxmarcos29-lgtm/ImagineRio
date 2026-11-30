// Criação do banco a partir dos arquivos de dados versionados.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, now, setMeta } from '../db.js';
import { streetKey } from './address.js';
import { rebuildLocations } from './geocode.js';
import { buildEntities, analyze } from './analysis.js';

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
    const insS = db.prepare('INSERT INTO streets(id, name, current_name, certainty, geom, notes, updated_at) VALUES(?,?,?,?,?,?,?)');
    const insA = db.prepare("INSERT OR IGNORE INTO street_aliases(key, street_id, label, source) VALUES(?,?,?, 'gazetteer')");
    for (const s of gaz) {
      insS.run(s.id, s.nome, s.atual || '', s.certeza || 'baixa', JSON.stringify(s.geom || []), s.nota || '', now());
      for (const label of [s.nome, ...(s.aliases || [])]) {
        const k = streetKey(label.replace(/\s*\(.*\)$/, ''));
        if (k) insA.run(k, s.id, label);
      }
    }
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
  log.info(`Análise: ${res.suggestions} sugestões para revisão. Total ${Date.now() - t0} ms.`);
}
