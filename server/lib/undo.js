// "Desfazer" para as ações da administração.
//
// Enquanto uma ação roda dentro de `action()`, gatilhos temporários gravam em
// undo_log o comando que reverte cada linha alterada. `undoAction()` executa
// esses comandos de trás para frente. As posições no mapa (locations) são
// derivadas e recalculadas depois, por isso não entram no registro.
import { audit, now, openDb, tx, undoState } from '../db.js';

// Tabela -> colunas que identificam a linha. Nas tabelas que a reanálise
// recria (vínculos e sugestões) a chave textual entra na busca, para nunca
// alterar outra linha que tenha reaproveitado o mesmo id.
const TABLES = {
  records: ['id'],
  entities: ['id'],
  entity_redirects: ['old_id'],
  relationships: ['id', 'key'],
  suggestions: ['key'],
  streets: ['id'],
  street_aliases: ['key'],
};

const lit = (s) => `'${s.replace(/'/g, "''")}'`;
const where = (cols, row) => cols.map((c) => `${lit(`${c} IS `)} || quote(${row}."${c}")`).join(` || ' AND ' || `);

/** Instala os gatilhos na conexão (uma vez por processo). */
const installed = new WeakSet();
function installUndo(db) {
  if (installed.has(db)) return;
  db.exec('CREATE TEMP TABLE IF NOT EXISTS undo_state(grp INTEGER)');
  const log = (tbl, pk, sql) => `INSERT INTO undo_log(grp, tbl, pk, sql) SELECT grp, '${tbl}', ${pk}, ${sql} FROM undo_state;`;
  const on = '(SELECT COUNT(*) FROM undo_state) > 0';
  for (const [tbl, keys] of Object.entries(TABLES)) {
    const cols = db.prepare(`PRAGMA table_info(${tbl})`).all().map((c) => c.name);
    // o id de uma sugestão pode mudar numa reanálise; a chave é que vale
    const settable = tbl === 'suggestions' ? cols.filter((c) => c !== 'id') : cols;
    const set = settable.map((c) => `${lit(`"${c}"=`)} || quote(OLD."${c}")`).join(` || ',' || `);
    const vals = cols.map((c) => `quote(OLD."${c}")`).join(` || ',' || `);
    const names = cols.map((c) => `"${c}"`).join(',');
    const pk = (row) => `CAST(${row}."${keys[0]}" AS TEXT)`;
    db.exec(`
      CREATE TEMP TRIGGER IF NOT EXISTS undo_${tbl}_i AFTER INSERT ON main.${tbl} WHEN ${on} BEGIN
        ${log(tbl, pk('NEW'), `'DELETE FROM ${tbl} WHERE ' || ${where(keys, 'NEW')}`)} END;
      CREATE TEMP TRIGGER IF NOT EXISTS undo_${tbl}_u AFTER UPDATE ON main.${tbl} WHEN ${on} BEGIN
        ${log(tbl, pk('OLD'), `'UPDATE ${tbl} SET ' || ${set} || ' WHERE ' || ${where(keys, 'NEW')}`)} END;
      CREATE TEMP TRIGGER IF NOT EXISTS undo_${tbl}_d AFTER DELETE ON main.${tbl} WHEN ${on} BEGIN
        ${log(tbl, pk('OLD'), `${lit(`INSERT INTO ${tbl}(${names}) VALUES(`)} || ${vals} || ')'`)} END;`);
  }
  // Favoritos são dos visitantes: ao desfazer, devolvemos só o destino e nunca
  // sobrescrevemos uma anotação escrita depois da mesclagem.
  const same = `'user_id=' || NEW.user_id || ' AND kind=' || quote(NEW.kind) || ' AND target=' || quote(NEW.target)`;
  const favPk = (r) => `${r}.user_id || ':' || ${r}.kind || ':' || ${r}.target`;
  db.exec(`
    CREATE TEMP TRIGGER IF NOT EXISTS undo_fav_u AFTER UPDATE OF target ON main.favorites WHEN ${on} BEGIN
      ${log('favorites', favPk('OLD'), `'UPDATE OR IGNORE favorites SET target=' || quote(OLD.target) || ' WHERE ' || ${same}`)} END;
    CREATE TEMP TRIGGER IF NOT EXISTS undo_fav_d AFTER DELETE ON main.favorites WHEN ${on} BEGIN
      ${log('favorites', favPk('OLD'), `'INSERT OR IGNORE INTO favorites(user_id,kind,target,note,created_at) SELECT ' || OLD.user_id || ',' || quote(OLD.kind) || ',' || quote(OLD.target) || ',' || quote(OLD.note) || ',' || quote(OLD.created_at) || ' WHERE EXISTS(SELECT 1 FROM users WHERE id=' || OLD.user_id || ')'`)} END;`);
  installed.add(db);
}

/** Executa uma alteração da administração em transação, guardando como desfazê-la. */
export function action(fn) {
  installUndo(openDb());
  return tx((db) => {
    const grp = db.prepare('SELECT IFNULL(MAX(undo_group), 0) + 1 g FROM audit').get().g;
    db.prepare('INSERT INTO undo_state(grp) VALUES(?)').run(grp);
    undoState.group = grp;
    try {
      return fn(db);
    } finally {
      undoState.group = null;
      db.exec('DELETE FROM undo_state');
    }
  });
}

/** Desfaz a ação registrada na linha `auditId` do histórico. */
export function undoAction(auditId, user) {
  return tx((db) => {
    const a = db.prepare('SELECT * FROM audit WHERE id = ?').get(auditId);
    if (!a) throw new Error('Ação não encontrada.');
    if (a.undone_at) throw new Error('Esta ação já foi desfeita.');
    const rows = a.undo_group == null ? [] : db.prepare('SELECT * FROM undo_log WHERE grp = ? ORDER BY id DESC').all(a.undo_group);
    if (!rows.length) throw new Error('Esta ação não pode ser desfeita.');
    const later = db.prepare(`SELECT x.id, x.action, x.at FROM undo_log l JOIN undo_log m ON m.tbl = l.tbl AND m.pk = l.pk AND m.grp = ?
      JOIN audit x ON x.undo_group = l.grp AND x.undone_at IS NULL WHERE l.grp > ? ORDER BY x.id DESC LIMIT 1`).get(a.undo_group, a.undo_group);
    if (later) throw new Error(`Uma alteração mais recente mexeu nos mesmos dados ("${later.action}", nº ${later.id}). Desfaça essa primeiro.`);
    for (const r of rows) db.exec(r.sql);
    db.prepare('UPDATE audit SET undone_at = ?, undone_by = ? WHERE undo_group = ?').run(now(), user, a.undo_group);
    audit(user, 'desfazer', `historico:${auditId}`, { acao: a.action, alvo: a.target });
  });
}
