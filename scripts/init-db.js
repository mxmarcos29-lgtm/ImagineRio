// Cria o banco a partir de data/almanak.json e data/gazetteer.json.
// Uso: npm run db:init            (não faz nada se o banco já existir)
//      npm run db:init -- --force (APAGA o banco e todas as correções feitas!)
import fs from 'node:fs';
import { openDb, closeDb, DB_PATH } from '../server/db.js';
import { createBackup } from '../server/lib/backup.js';
import { initializeDatabase } from '../server/lib/init.js';

if (fs.existsSync(DB_PATH)) {
  if (!process.argv.includes('--force')) {
    console.error(`O banco ${DB_PATH} já existe. Use "npm run db:init -- --force" para recriá-lo (as correções feitas serão perdidas).`);
    process.exit(1);
  }
  openDb();
  console.log(`Cópia de segurança do banco anterior: ${createBackup('manual')}`);
  closeDb();
  for (const f of [DB_PATH, `${DB_PATH}-wal`, `${DB_PATH}-shm`]) fs.rmSync(f, { force: true });
}
initializeDatabase(openDb());
closeDb();
