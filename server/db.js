// Acesso ao banco SQLite (módulo nativo node:sqlite, sem dependências).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.join(ROOT, 'data');
export const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'historias-atlanticas.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY,
  source_id TEXT UNIQUE,
  category TEXT NOT NULL,
  year INTEGER,
  name TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  ad TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  orig_name TEXT, orig_address TEXT, orig_year INTEGER,
  entity_id INTEGER,
  hidden INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_records_entity ON records(entity_id);
CREATE INDEX IF NOT EXISTS idx_records_year ON records(year);

CREATE TABLE IF NOT EXISTS locations (
  id INTEGER PRIMARY KEY,
  record_id INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  text TEXT, street_text TEXT, street_key TEXT, street_id TEXT,
  number INTEGER, suffix TEXT, role TEXT, complement TEXT,
  lat REAL, lng REAL, precision TEXT, match TEXT
);
CREATE INDEX IF NOT EXISTS idx_locations_record ON locations(record_id);
CREATE INDEX IF NOT EXISTS idx_locations_street ON locations(street_id);
CREATE INDEX IF NOT EXISTS idx_locations_key ON locations(street_key);

CREATE TABLE IF NOT EXISTS streets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  current_name TEXT NOT NULL DEFAULT '',
  certainty TEXT NOT NULL DEFAULT 'baixa',
  geom TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS street_aliases (
  key TEXT PRIMARY KEY,
  street_id TEXT NOT NULL,
  label TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'gazetteer'
);

CREATE TABLE IF NOT EXISTS entities (
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'pessoa',
  name_key TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_entities_key ON entities(name_key);

CREATE TABLE IF NOT EXISTS relationships (
  id INTEGER PRIMARY KEY,
  key TEXT UNIQUE,
  a_id INTEGER NOT NULL,
  b_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  start_year INTEGER, end_year INTEGER,
  status TEXT NOT NULL DEFAULT 'sugerida',
  confidence REAL NOT NULL DEFAULT 0.5,
  evidence TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT 'auto',
  created_at TEXT, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_rel_a ON relationships(a_id);
CREATE INDEX IF NOT EXISTS idx_rel_b ON relationships(b_id);

CREATE TABLE IF NOT EXISTS suggestions (
  id INTEGER PRIMARY KEY,
  key TEXT UNIQUE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  confidence REAL NOT NULL DEFAULT 0.5,
  status TEXT NOT NULL DEFAULT 'pendente',
  created_at TEXT, resolved_at TEXT, resolved_by TEXT, resolution TEXT
);
CREATE INDEX IF NOT EXISTS idx_sugg_status ON suggestions(status, type);

CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  user TEXT,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  pass_hash TEXT NOT NULL,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL
);
-- recuperação de senha: pedido do usuário e link de uso único (guardado só o hash)
CREATE TABLE IF NOT EXISTS password_resets (
  user_id INTEGER PRIMARY KEY,
  requested_at TEXT,
  token_hash TEXT,
  expires_at TEXT
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,          -- 'entity' (pessoa/firma/instituição) ou 'street' (logradouro)
  target TEXT NOT NULL,        -- id da entidade ou do logradouro
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT,
  PRIMARY KEY (user_id, kind, target)
);

-- perfis removidos por mesclagem: links antigos levam ao perfil que ficou
CREATE TABLE IF NOT EXISTS entity_redirects (
  old_id INTEGER PRIMARY KEY,
  old_slug TEXT,
  new_id INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_redirect_slug ON entity_redirects(old_slug);

-- comandos que revertem cada ação da administração (ver lib/undo.js)
CREATE TABLE IF NOT EXISTS undo_log (
  id INTEGER PRIMARY KEY,
  grp INTEGER NOT NULL,
  tbl TEXT NOT NULL,
  pk TEXT NOT NULL,
  sql TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_undo_grp ON undo_log(grp);
CREATE INDEX IF NOT EXISTS idx_undo_row ON undo_log(tbl, pk);
`;

/** Migrações simples para bancos criados por versões anteriores. */
function migrate(d) {
  const cols = new Set(d.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  // usuários antigos eram todos administradores
  if (!cols.has('role')) d.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'admin'");
  if (!cols.has('display_name')) d.exec("ALTER TABLE users ADD COLUMN display_name TEXT NOT NULL DEFAULT ''");
  const aud = new Set(d.prepare('PRAGMA table_info(audit)').all().map((c) => c.name));
  if (!aud.has('undo_group')) d.exec('ALTER TABLE audit ADD COLUMN undo_group INTEGER');
  if (!aud.has('undone_at')) d.exec('ALTER TABLE audit ADD COLUMN undone_at TEXT');
  if (!aud.has('undone_by')) d.exec('ALTER TABLE audit ADD COLUMN undone_by TEXT');
}

/**
 * Identifica o verbete do Almanak a que uma linha da planilha pertence. O mesmo
 * verbete foi transcrito em várias abas (lojas, armazéns, depósitos de drogas...)
 * e deve ser contado uma vez. Usa a transcrição original, para que corrigir uma
 * das linhas não crie um verbete a mais. Sem página, cada linha conta por si.
 */
export const entryKey = (r = 'records') => `CASE WHEN ${r}.reference GLOB '*p*[0-9]*' THEN
  IFNULL(${r}.orig_year, '') || '|' || REPLACE(LOWER(${r}.orig_name), '°', 'º') || '|' || REPLACE(LOWER(${r}.orig_address), '°', 'º') || '|' || ${r}.reference
  ELSE '#' || ${r}.id END`;

let db;

export function openDb(file = DB_PATH) {
  if (db) return db;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF; PRAGMA synchronous = NORMAL;');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

export function closeDb() {
  if (db) db.close();
  db = undefined;
}

export const now = () => new Date().toISOString();

export function tx(fn) {
  const d = openDb();
  d.exec('BEGIN');
  try {
    const r = fn(d);
    d.exec('COMMIT');
    return r;
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
}

export function getMeta(key, fallback = null) {
  const row = openDb().prepare('SELECT value FROM meta WHERE key = ?').get(key);
  return row ? JSON.parse(row.value) : fallback;
}

export function setMeta(key, value) {
  openDb().prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

/** Grupo da ação em andamento (preenchido por lib/undo.js). */
export const undoState = { group: null };

export function audit(user, action, target, detail) {
  openDb().prepare('INSERT INTO audit(at, user, action, target, detail, undo_group) VALUES(?,?,?,?,?,?)')
    .run(now(), user || null, action, target || null, detail ? JSON.stringify(detail) : null, undoState.group);
}
