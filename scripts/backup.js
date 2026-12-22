// Cria uma cópia de segurança do banco. Uso: npm run db:backup
import fs from 'node:fs';
import { closeDb, DB_PATH } from '../server/db.js';
import { BACKUP_DIR, createBackup } from '../server/lib/backup.js';

if (!fs.existsSync(DB_PATH)) {
  console.log('Ainda não há banco de dados; nada a copiar.');
} else {
  console.log(`Cópia criada: ${createBackup('manual')} (em ${BACKUP_DIR})`);
  closeDb();
}
