// Prazo de guarda dos dados pessoais citado na Política de privacidade.
import { openDb, tx } from '../db.js';

const CONTACT_DAYS = 180;

/** Apaga o contato deixado em relatos resolvidos há mais de CONTACT_DAYS dias. */
export function purgeContacts() {
  const db = openDb();
  const limit = new Date(Date.now() - CONTACT_DAYS * 864e5).toISOString();
  const old = db.prepare("SELECT key FROM suggestions WHERE type = 'relato' AND status != 'pendente' AND resolved_at < ? AND json_extract(payload, '$.contact') != ''").all(limit);
  if (!old.length) return 0;
  tx(() => {
    for (const { key } of old) {
      db.prepare("UPDATE suggestions SET payload = json_set(payload, '$.contact', '') WHERE key = ?").run(key);
      // o registro de "desfazer" também guarda uma cópia do contato
      db.prepare("DELETE FROM undo_log WHERE tbl = 'suggestions' AND pk = ?").run(key);
    }
  });
  return old.length;
}

export function schedulePurge() {
  purgeContacts();
  setInterval(purgeContacts, 864e5).unref();
}
