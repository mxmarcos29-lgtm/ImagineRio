// Volta o banco para uma cópia de segurança. FECHE O SERVIDOR ANTES.
// Uso: npm run db:restore                  (lista as cópias)
//      npm run db:restore -- <nome.db>     (restaura; o banco atual é copiado antes)
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { closeDb, DB_PATH } from '../server/db.js';
import { BACKUP_DIR, createBackup, listBackups, validBackupName } from '../server/lib/backup.js';

const name = process.argv[2];
if (!name) {
  const items = listBackups();
  console.log(items.length ? 'Cópias disponíveis (mais recente primeiro):' : 'Nenhuma cópia encontrada.');
  for (const b of items) console.log(`  ${b.name}  ${new Date(b.at).toLocaleString('pt-BR')}  ${(b.size / 1e6).toFixed(1)} MB`);
  process.exit(0);
}
const src = path.join(BACKUP_DIR, name);
if (!validBackupName(name) || !fs.existsSync(src)) {
  console.error('Cópia não encontrada. Rode "npm run db:restore" para ver os nomes.');
  process.exit(1);
}
const check = new DatabaseSync(src, { readOnly: true });
const ok = check.prepare('PRAGMA integrity_check').get().integrity_check === 'ok';
check.close();
if (!ok) {
  console.error('Esta cópia está danificada; nada foi alterado.');
  process.exit(1);
}
if (fs.existsSync(DB_PATH)) {
  console.log(`Banco atual guardado em ${createBackup('manual')}`);
  closeDb();
}
const tmp = `${DB_PATH}.restaurando`;
fs.copyFileSync(src, tmp);
for (const f of [`${DB_PATH}-wal`, `${DB_PATH}-shm`]) fs.rmSync(f, { force: true });
fs.renameSync(tmp, DB_PATH);
console.log(`Banco restaurado a partir de ${name}. Pode abrir o site.`);
