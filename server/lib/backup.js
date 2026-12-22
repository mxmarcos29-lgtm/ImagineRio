// Cópias de segurança do banco, na pasta "backups" ao lado dele.
import fs from 'node:fs';
import path from 'node:path';
import { DB_PATH, openDb } from '../db.js';

export const BACKUP_DIR = path.join(path.dirname(DB_PATH), 'backups');
// quantas manter: diárias e as feitas antes de operações grandes (as manuais ficam para sempre)
const KEEP = { auto: Math.max(1, Number(process.env.BACKUP_KEEP) || 14), seguranca: 5 };
const NAME_RE = /^backup-\d{8}-\d{9}-(auto|manual|seguranca)\.db$/;
const DAY = 864e5;

export const validBackupName = (n) => NAME_RE.test(String(n));

export function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs.readdirSync(BACKUP_DIR).filter(validBackupName).sort().reverse().map((name) => {
    const st = fs.statSync(path.join(BACKUP_DIR, name));
    return { name, size: st.size, at: st.mtime.toISOString(), kind: name.match(NAME_RE)[1] };
  });
}

/** Cria uma cópia íntegra mesmo com o site em uso. As manuais nunca são apagadas. */
export function createBackup(kind = 'manual') {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const [d, t] = new Date().toISOString().split('T');
  const name = `backup-${d.replace(/-/g, '')}-${t.replace(/\D/g, '')}-${kind}.db`;
  openDb().prepare('VACUUM INTO ?').run(path.join(BACKUP_DIR, name));
  if (KEEP[kind]) for (const old of listBackups().filter((b) => b.kind === kind).slice(KEEP[kind])) fs.rmSync(path.join(BACKUP_DIR, old.name));
  return name;
}

/** Garante uma cópia por dia enquanto o servidor estiver ligado. */
export function scheduleBackups(log = console) {
  const run = () => {
    try {
      const last = listBackups().find((b) => b.kind === 'auto');
      if (last && Date.now() - Date.parse(last.at) < DAY) return;
      log.info(`Cópia de segurança criada: ${createBackup('auto')}`);
    } catch (e) {
      log.error(`Falha ao criar a cópia de segurança: ${e.message}`);
    }
  };
  run();
  setInterval(run, DAY / 24).unref();
}
